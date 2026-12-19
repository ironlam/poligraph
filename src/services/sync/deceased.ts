import { db } from "@/lib/db";
import { DataSource } from "@/generated/prisma";
import { HTTPClient } from "@/lib/api/http-client";
import { WIKIDATA_SPARQL_RATE_LIMIT_MS } from "@/config/rate-limits";
import { createSyncLogger } from "@/lib/sync/logger";

const log = createSyncLogger("deceased");

const sparqlClient = new HTTPClient({ rateLimitMs: WIKIDATA_SPARQL_RATE_LIMIT_MS });

interface DeceasedSyncResult {
  success: boolean;
  checked: number;
  updated: number;
  errors: string[];
}

/**
 * Fetch death dates from Wikidata for politicians with Wikidata IDs
 */
async function fetchDeathDatesFromWikidata(wikidataIds: string[]): Promise<Map<string, Date>> {
  const results = new Map<string, Date>();

  // 200 ids per query keeps the URL under 4,000 characters, which Wikidata accepts. At 50 the
  // weekly run sent about 575 queries, drew 429s and ran into its 10-minute limit (#1355).
  const batchSize = 200;
  for (let i = 0; i < wikidataIds.length; i += batchSize) {
    const batch = wikidataIds.slice(i, i + batchSize);
    const values = batch.map((id) => `wd:${id}`).join(" ");

    const query = `
      SELECT ?person ?deathDate WHERE {
        VALUES ?person { ${values} }
        ?person wdt:P570 ?deathDate .
      }
    `;

    try {
      const url = `https://query.wikidata.org/sparql?query=${encodeURIComponent(query)}&format=json`;
      const { data } = await sparqlClient.get<{
        results?: {
          bindings: Array<{ person?: { value: string }; deathDate?: { value: string } }>;
        };
      }>(url);

      for (const binding of data.results?.bindings || []) {
        const wikidataId = binding.person?.value?.replace("http://www.wikidata.org/entity/", "");
        const deathDateStr = binding.deathDate?.value;

        if (wikidataId && deathDateStr) {
          const deathDate = new Date(deathDateStr);
          if (!isNaN(deathDate.getTime())) {
            results.set(wikidataId, deathDate);
          }
        }
      }
    } catch (error) {
      log.warn(`Error querying Wikidata batch: ${error}`);
    }
  }

  return results;
}

/**
 * Sync death dates from Wikidata for all politicians with Wikidata IDs
 */
export async function syncDeceasedFromWikidata(): Promise<DeceasedSyncResult> {
  const result: DeceasedSyncResult = {
    success: false,
    checked: 0,
    updated: 0,
    errors: [],
  };

  try {
    log.info("Starting deceased sync from Wikidata...");

    // Get all politicians with Wikidata IDs who don't have a death date yet
    const politiciansWithWikidata = await db.externalId.findMany({
      where: {
        source: DataSource.WIKIDATA,
        politician: {
          deathDate: null,
        },
      },
      select: {
        externalId: true,
        politicianId: true,
        politician: {
          select: { fullName: true },
        },
      },
    });

    log.info(`Found ${politiciansWithWikidata.length} politicians with Wikidata IDs to check`);
    result.checked = politiciansWithWikidata.length;

    if (politiciansWithWikidata.length === 0) {
      result.success = true;
      return result;
    }

    // Fetch death dates from Wikidata
    const wikidataIds = politiciansWithWikidata.map((p) => p.externalId);
    const deathDates = await fetchDeathDatesFromWikidata(wikidataIds);

    log.info(`Found ${deathDates.size} death dates in Wikidata`);

    // Update politicians with death dates
    for (const politician of politiciansWithWikidata) {
      const deathDate = deathDates.get(politician.externalId);
      if (deathDate && politician.politicianId) {
        await db.politician.update({
          where: { id: politician.politicianId },
          data: { deathDate },
        });
        result.updated++;
        log.info(
          `Updated ${politician.politician?.fullName}: deceased ${deathDate.toISOString().split("T")[0]}`
        );
      }
    }

    result.success = true;
    log.info("\nDeceased sync completed", { result });
  } catch (error) {
    result.errors.push(String(error));
    log.error("Deceased sync failed", { error });
  }

  return result;
}

/**
 * Close the current mandates of deceased politicians.
 *
 * The death date becomes the end date, so a closure can be told apart from any other and undone
 * if the death date proves wrong. A mandate that started after the recorded death is left open:
 * that death date is the error, not the mandate. A wrong Wikidata link once gave 113 living
 * mayors the death date of a namesake, and this pass closed their mandates without a trace.
 */
export async function updateDeceasedMandates(): Promise<number> {
  const count = await db.$executeRaw`
    UPDATE "Mandate" m
    SET "isCurrent" = false, "endDate" = COALESCE(m."endDate", p."deathDate")
    FROM "Politician" p
    WHERE p.id = m."politicianId"
      AND m."isCurrent" = true
      AND p."deathDate" IS NOT NULL
      AND p."deathDate" >= m."startDate"
  `;

  log.info(`Marked ${count} mandates as not current for deceased politicians`);
  return count;
}

/**
 * Get stats on deceased politicians
 */
export async function getDeceasedStats() {
  const [total, deceased, deceasedWithCurrentMandate] = await Promise.all([
    db.politician.count(),
    db.politician.count({ where: { deathDate: { not: null } } }),
    db.politician.count({
      where: {
        deathDate: { not: null },
        mandates: { some: { isCurrent: true } },
      },
    }),
  ]);

  return {
    total,
    deceased,
    alive: total - deceased,
    deceasedWithCurrentMandate,
  };
}
