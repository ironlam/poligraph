import { db } from "@/lib/db";
import { DataSource, DeclarationType, MandateType, Prisma } from "@/generated/prisma";
import { parse } from "csv-parse/sync";
import { HATVPCSV, HATVPSyncResult, HATVP_DOCUMENT_TYPE_MAPPING } from "./types";
import { HTTPClient } from "@/lib/api/http-client";
import { HATVP_RATE_LIMIT_MS } from "@/config/rate-limits";
import { parseHATVPXml } from "./hatvp-xml";
import { DeclarationDetails } from "@/types/hatvp";
import { upsertPoliticianExternalId } from "@/lib/prisma-helpers";
import { shouldUpdatePhoto } from "@/config/photos";

const client = new HTTPClient({ rateLimitMs: HATVP_RATE_LIMIT_MS });

const DIA_TYPES = new Set(["di", "dim", "dia", "diam"]);

const HATVP_CSV_URL = "https://www.hatvp.fr/livraison/opendata/liste.csv";

/**
 * Fetch and parse HATVP declarations CSV
 */
async function fetchHATVPCSV(): Promise<HATVPCSV[]> {
  console.log(`Fetching HATVP data from: ${HATVP_CSV_URL}`);

  const { data: csvText } = await client.getText(HATVP_CSV_URL);
  const records = parse(csvText, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    delimiter: ";",
    bom: true,
  }) as HATVPCSV[];

  console.log(`Parsed ${records.length} declaration records`);
  return records;
}

/**
 * Filter declarations for our target mandate types
 */
function filterRelevantDeclarations(records: HATVPCSV[]): HATVPCSV[] {
  const relevantTypes = [
    "depute",
    "senateur",
    "gouvernement",
    "europe",
    "president",
    "commune",
    ...Object.keys(LOCAL_EXECUTIVE_MANDATES),
  ];
  return records.filter((r) => relevantTypes.includes(r.type_mandat));
}

/**
 * Regional and departmental declarations, read since a president of region running for the
 * Élysée had seven published declarations and none on this site.
 *
 * These two lists add some four thousand local office holders, most of them unknown to us, so a
 * first name and a last name are not enough: a namesake would put a stranger's assets on a
 * national figure's page. Such a record is attached only on proof of identity: the HATVP id we
 * already hold for the person, or a single namesake who holds a mandate of that very level.
 */
export const LOCAL_EXECUTIVE_MANDATES: Record<string, MandateType[]> = {
  region: [
    MandateType.PRESIDENT_REGION,
    MandateType.VICE_PRESIDENT_REGION,
    MandateType.CONSEILLER_REGIONAL,
  ],
  departement: [
    MandateType.PRESIDENT_DEPARTEMENT,
    MandateType.VICE_PRESIDENT_DEPARTEMENT,
    MandateType.CONSEILLER_DEPARTEMENTAL,
  ],
};

/** The ids under which a HATVP person may already be stored: `classement`, or the page path. */
export function hatvpIdentityKeys(decl: Pick<HATVPCSV, "classement" | "url_dossier">): string[] {
  return [decl.classement, decl.url_dossier?.replace(/^\//, "")].filter((key): key is string =>
    Boolean(key && key.trim())
  );
}

async function findLocalExecutive(decl: HATVPCSV): Promise<string | null> {
  const keys = hatvpIdentityKeys(decl);
  if (keys.length > 0) {
    const known = await db.externalId.findFirst({
      where: { source: DataSource.HATVP, externalId: { in: keys } },
      select: { politicianId: true },
    });
    if (known?.politicianId) return known.politicianId;
  }

  const namesakes = await db.politician.findMany({
    where: {
      firstName: { equals: decl.prenom, mode: "insensitive" },
      lastName: { equals: decl.nom, mode: "insensitive" },
      mandates: { some: { type: { in: LOCAL_EXECUTIVE_MANDATES[decl.type_mandat] } } },
    },
    select: { id: true },
    take: 2,
  });
  return namesakes.length === 1 ? namesakes[0]!.id : null;
}

/**
 * Find politician by external ID (AN or Sénat)
 */
async function findPoliticianByExternalId(
  idOrigine: string,
  typeMandt: string
): Promise<string | null> {
  if (!idOrigine || idOrigine.trim() === "") return null;

  // Determine source based on mandate type
  let source: DataSource;
  let externalId = idOrigine;

  if (typeMandt === "depute") {
    source = DataSource.ASSEMBLEE_NATIONALE;
    // AN IDs are like "PA841729" but HATVP has just "841729"
    externalId = `PA${idOrigine}`;
  } else if (typeMandt === "senateur") {
    source = DataSource.SENAT;
    // Sénat IDs have various formats, try as-is first
    externalId = idOrigine.replace(/[A-Za-z]$/, ""); // Remove suffix letter if present
  } else {
    return null;
  }

  // Try to find by external ID
  const found = await db.externalId.findFirst({
    where: {
      source,
      OR: [{ externalId }, { externalId: idOrigine }, { externalId: `PA${idOrigine}` }],
    },
    select: { politicianId: true },
  });

  return found?.politicianId || null;
}

/**
 * Find politician by name (fallback)
 */
async function findPoliticianByName(prenom: string, nom: string): Promise<string | null> {
  // Normalize name (HATVP has uppercase names)
  const normalizedNom = nom.charAt(0).toUpperCase() + nom.slice(1).toLowerCase();

  const found = await db.politician.findFirst({
    where: {
      OR: [
        {
          firstName: { equals: prenom, mode: "insensitive" },
          lastName: { equals: nom, mode: "insensitive" },
        },
        {
          firstName: { equals: prenom, mode: "insensitive" },
          lastName: { equals: normalizedNom, mode: "insensitive" },
        },
      ],
    },
    select: { id: true },
  });

  return found?.id || null;
}

/**
 * Map HATVP document type to DeclarationType
 */
function getDeclarationType(typeDoc: string): DeclarationType {
  const mapping = HATVP_DOCUMENT_TYPE_MAPPING[typeDoc];
  switch (mapping) {
    case "INTERETS":
      return DeclarationType.INTERETS;
    case "PATRIMOINE_DEBUT_MANDAT":
      return DeclarationType.PATRIMOINE_DEBUT_MANDAT;
    case "PATRIMOINE_FIN_MANDAT":
      return DeclarationType.PATRIMOINE_FIN_MANDAT;
    case "PATRIMOINE_MODIFICATION":
      return DeclarationType.PATRIMOINE_MODIFICATION;
    default:
      return DeclarationType.INTERETS;
  }
}

/**
 * Extract year from declaration
 */
function extractYear(datePublication: string, dateDepot: string): number {
  const dateStr = datePublication || dateDepot;
  if (dateStr && dateStr.length >= 4) {
    const year = parseInt(dateStr.substring(0, 4), 10);
    if (!isNaN(year)) return year;
  }
  return new Date().getFullYear();
}

/**
 * Fetch and parse HATVP XML declaration
 */
async function fetchAndParseXml(openDataFilename: string): Promise<DeclarationDetails | null> {
  try {
    const url = `https://www.hatvp.fr/livraison/dossiers/${openDataFilename}`;
    const { data: xmlText } = await client.getText(url);
    return parseHATVPXml(xmlText);
  } catch (error) {
    console.error(`Failed to fetch/parse XML ${openDataFilename}:`, error);
    return null;
  }
}

/**
 * Sync a single declaration
 */
async function syncDeclaration(
  decl: HATVPCSV,
  politicianId: string,
  details: DeclarationDetails | null
): Promise<"created" | "updated" | "error"> {
  try {
    const declType = getDeclarationType(decl.type_document);
    const year = extractYear(decl.date_publication, decl.date_depot);
    const hatvpUrl = decl.url_dossier
      ? `https://www.hatvp.fr${decl.url_dossier}`
      : `https://www.hatvp.fr/consulter-les-declarations/`;

    // Check if declaration already exists
    const existing = await db.declaration.findUnique({
      where: {
        politicianId_type_year: {
          politicianId,
          type: declType,
          year,
        },
      },
    });

    const declarationData = {
      type: declType,
      year,
      hatvpUrl,
      pdfUrl: decl.nom_fichier
        ? `https://www.hatvp.fr/livraison/dossiers/${decl.nom_fichier}`
        : null,
      details: (details as unknown as Prisma.InputJsonValue) ?? undefined,
    };

    if (existing) {
      await db.declaration.update({
        where: { id: existing.id },
        data: declarationData,
      });
      return "updated";
    } else {
      await db.declaration.create({
        data: {
          ...declarationData,
          politicianId,
        },
      });
      return "created";
    }
  } catch (error) {
    console.error(`Error syncing declaration for politician ${politicianId}:`, error);
    return "error";
  }
}

/**
 * Update politician photo from HATVP if available and not already set
 */
async function updatePhotoFromHATVP(politicianId: string, photoUrl: string | null): Promise<void> {
  if (!photoUrl || photoUrl.trim() === "") return;

  const politician = await db.politician.findUnique({
    where: { id: politicianId },
    select: { photoUrl: true, photoSource: true },
  });

  // Only update if the new source has equal or higher priority than the current one
  if (shouldUpdatePhoto(politician?.photoSource, "hatvp")) {
    await db.politician.update({
      where: { id: politicianId },
      data: {
        photoUrl,
        photoSource: "hatvp",
      },
    });
  }
}

/**
 * Main sync function - imports HATVP declarations
 */
export async function syncHATVP(): Promise<HATVPSyncResult> {
  const result: HATVPSyncResult = {
    success: false,
    declarationsCreated: 0,
    declarationsUpdated: 0,
    politiciansMatched: 0,
    politiciansNotFound: 0,
    xmlParsed: 0,
    xmlErrors: 0,
    errors: [],
  };

  try {
    console.log("Starting HATVP sync...");

    // 1. Fetch data
    const allRecords = await fetchHATVPCSV();

    // 2. Filter relevant declarations
    const records = filterRelevantDeclarations(allRecords);
    console.log(`Filtered to ${records.length} relevant declarations`);

    // 3. Group by politician for efficient processing
    const byPolitician = new Map<string, HATVPCSV[]>();
    for (const decl of records) {
      const key = `${decl.prenom}|${decl.nom}|${decl.id_origine}`;
      if (!byPolitician.has(key)) {
        byPolitician.set(key, []);
      }
      byPolitician.get(key)!.push(decl);
    }

    console.log(`Processing ${byPolitician.size} unique politicians...`);

    // 4. Process each politician
    const notFoundPoliticians: string[] = [];

    for (const [_key, declarations] of byPolitician) {
      const firstDecl = declarations[0];

      let politicianId: string | null;
      if (firstDecl!.type_mandat in LOCAL_EXECUTIVE_MANDATES) {
        // Stricter than the name fallback below: see LOCAL_EXECUTIVE_MANDATES.
        politicianId = await findLocalExecutive(firstDecl!);
      } else {
        // Try to find politician by external ID first
        politicianId = await findPoliticianByExternalId(
          firstDecl!.id_origine,
          firstDecl!.type_mandat
        );

        // Fallback to name matching
        if (!politicianId) {
          politicianId = await findPoliticianByName(firstDecl!.prenom, firstDecl!.nom);
        }
      }

      if (!politicianId) {
        result.politiciansNotFound++;
        notFoundPoliticians.push(
          `${firstDecl!.prenom} ${firstDecl!.nom} (${firstDecl!.type_mandat})`
        );
        continue;
      }

      result.politiciansMatched++;

      // Update photo if available
      await updatePhotoFromHATVP(politicianId, firstDecl!.url_photo);

      // Create HATVP external ID (classement = canonical HATVP person ID, Wikidata P4703)
      if (firstDecl!.classement) {
        const hatvpUrl = firstDecl!.url_dossier
          ? `https://www.hatvp.fr${firstDecl!.url_dossier}`
          : `https://www.hatvp.fr/fiche-nominative/?declarant=${firstDecl!.classement}`;
        await upsertPoliticianExternalId(
          politicianId,
          DataSource.HATVP,
          firstDecl!.classement,
          hatvpUrl
        );
      }

      // Sync all declarations for this politician
      for (const decl of declarations) {
        // Fetch XML details for DIA-type declarations (skip if already parsed)
        let details: DeclarationDetails | null = null;
        if (decl.open_data && DIA_TYPES.has(decl.type_document)) {
          const declType = getDeclarationType(decl.type_document);
          const year = extractYear(decl.date_publication, decl.date_depot);
          const existing = await db.declaration.findUnique({
            where: {
              politicianId_type_year: { politicianId, type: declType, year },
            },
            select: { details: true },
          });

          if (existing?.details == null) {
            details = await fetchAndParseXml(decl.open_data);
            if (details) result.xmlParsed++;
            else result.xmlErrors++;
          }
        }

        const status = await syncDeclaration(decl, politicianId, details);
        if (status === "created") result.declarationsCreated++;
        else if (status === "updated") result.declarationsUpdated++;
        else result.errors.push(`Declaration for ${firstDecl!.prenom} ${firstDecl!.nom}`);
      }
    }

    // Log some not found politicians for debugging
    if (notFoundPoliticians.length > 0) {
      console.log(`\nPoliticians not found (first 10):`);
      notFoundPoliticians.slice(0, 10).forEach((p) => console.log(`  - ${p}`));
      if (notFoundPoliticians.length > 10) {
        console.log(`  ... and ${notFoundPoliticians.length - 10} more`);
      }
    }

    result.success = true;
    console.log("\nSync completed:", result);
  } catch (error) {
    result.errors.push(String(error));
    console.error("Sync failed:", error);
  }

  return result;
}

/**
 * Get HATVP stats
 */
export async function getHATVPStats() {
  const [totalDeclarations, politiciansWithDeclarations] = await Promise.all([
    db.declaration.count(),
    db.politician.count({
      where: { declarations: { some: {} } },
    }),
  ]);

  return {
    totalDeclarations,
    politiciansWithDeclarations,
  };
}
