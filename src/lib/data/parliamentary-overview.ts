import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { POLITICIAN_VOTES_TAG } from "@/lib/cache-tags";
import { AN_SEAT_COUNT } from "@/config/labels";
import {
  KEY_TEXTS_LIMIT,
  chamberParticipationAverage,
  groupAgreement,
  keyTextTitle,
  PART_TITLE_PATTERN,
  WHOLE_TEXT_TITLE_PATTERN,
  type ParliamentaryChamber,
} from "@/lib/votes/parliamentary-overview";
import type { GroupPosition, VotePosition } from "@/generated/prisma";
import type { ChamberParticipationBenchmark, KeyTextVote } from "@/types/parliamentary-overview";

/**
 * Reads of the parliamentary overview at the top of a sitting parliamentarian's profile. Read
 * live beside the profile document, like the parliamentary path, so the document and its write
 * points stay as they are. Both reads are cached per argument under the votes tags.
 */

/**
 * Average participation at the Assemblée nationale over the scrutins held since `sinceIso`, the
 * first day of the deputy's mandate: the benchmark covers the same scrutins as the rate beside it.
 * One aggregate over the Scrutin table (about 10,500 rows for the 17th legislature, 2027-01-01),
 * through the (chamber, votingDate) index. The argument takes one value per mandate start date,
 * a few dozen at most.
 */
export async function getAnParticipationBenchmark(
  sinceIso: string,
  untilIso: string | null
): Promise<ChamberParticipationBenchmark | null> {
  "use cache";
  cacheTag("votes");
  cacheLife("synced");

  const since = new Date(sinceIso);
  const until = untilIso ? new Date(untilIso) : null;
  const rows = await db.$queryRaw<{ scrutins: number; expressed: number }[]>`
    SELECT COUNT(*)::int AS scrutins,
      COALESCE(SUM(s."votesFor" + s."votesAgainst" + s."votesAbstain"), 0)::int AS expressed
    FROM "Scrutin" s
    WHERE s.chamber = 'AN'::"Chamber"
      AND s."votingDate" >= ${since}
      AND (${until}::timestamp IS NULL OR s."votingDate" <= ${until})
  `;
  const row = rows[0];
  if (!row) return null;
  const average = chamberParticipationAverage(row.expressed, row.scrutins, AN_SEAT_COUNT);
  return average === null ? null : { average, scrutins: row.scrutins };
}

type KeyTextRow = {
  id: string;
  slug: string | null;
  title: string;
  votingDate: Date;
  shortTitle: string | null;
  position: VotePosition | null;
  groupPosition: GroupPosition | null;
};

/**
 * The person's votes on the key final votes held in their chamber since their mandate began: the
 * vote on a whole text, flagged as a key vote by the importance score. One row per legislative
 * dossier (its latest reading), the most important first, bounded by KEY_TEXTS_LIMIT.
 *
 * The group position is the one of the person's current group, and only where the attribution
 * rule of `group-attribution.ts` holds (an Assemblée group attests only the scrutins of its own
 * legislature).
 */
export async function getPoliticianKeyTexts(
  politicianId: string,
  chamber: ParliamentaryChamber,
  sinceIso: string
): Promise<KeyTextVote[]> {
  "use cache";
  cacheTag("votes", POLITICIAN_VOTES_TAG);
  cacheLife("synced");

  const since = new Date(sinceIso);
  const mandateType = chamber === "AN" ? "DEPUTE" : "SENATEUR";
  const rows = await db.$queryRaw<KeyTextRow[]>`
    WITH grp AS (
      SELECT mp."parliamentaryGroupId" AS id
      FROM "Mandate" m
      JOIN "MandateParliamentary" mp ON mp."mandateId" = m.id
      WHERE m."politicianId" = ${politicianId}
        AND m."isCurrent" = true
        AND m.type = ${mandateType}::"MandateType"
      LIMIT 1
    ),
    latest AS (
      SELECT DISTINCT ON (COALESCE(s."dossierLegislatifId", s.id))
        s.id, s.slug, s.title, s."votingDate", s.legislature, s.chamber,
        d."shortTitle", i.score
      FROM "Scrutin" s
      JOIN "ScrutinImportance" i ON i."scrutinId" = s.id AND i."isKeyVote" = true
      LEFT JOIN "LegislativeDossier" d ON d.id = s."dossierLegislatifId"
      WHERE s.chamber = ${chamber}::"Chamber"
        AND s.type = 'FINAL'::"ScrutinType"
        AND s.title ~* ${WHOLE_TEXT_TITLE_PATTERN}
        AND s.title !~* ${PART_TITLE_PATTERN}
        AND s."votingDate" >= ${since}
      ORDER BY COALESCE(s."dossierLegislatifId", s.id), s."votingDate" DESC, s.sequence DESC
    ),
    top AS (
      SELECT * FROM latest ORDER BY score DESC, "votingDate" DESC LIMIT ${KEY_TEXTS_LIMIT}
    )
    SELECT t.id, t.slug, t.title, t."votingDate", t."shortTitle",
      v.position::text AS position,
      gp.position::text AS "groupPosition"
    FROM top t
    LEFT JOIN "Vote" v ON v."scrutinId" = t.id AND v."politicianId" = ${politicianId}
    LEFT JOIN "ParliamentaryGroup" g ON g.id = (SELECT id FROM grp)
      AND (t.chamber = 'SENAT'::"Chamber" OR g.legislature = t.legislature)
    LEFT JOIN "ScrutinGroupPosition" gp ON gp."scrutinId" = t.id AND gp."groupId" = g.id
    ORDER BY t."votingDate" DESC
  `;

  return rows.map((row) => ({
    scrutinId: row.id,
    scrutinPath: row.slug ?? row.id,
    title: keyTextTitle({ dossierShortTitle: row.shortTitle, title: row.title }),
    votingDate: row.votingDate,
    position: row.position,
    agreement: groupAgreement(row.position, row.groupPosition),
  }));
}

export interface ParliamentaryOverviewData {
  chamber: ParliamentaryChamber;
  mandateStart: Date;
  benchmark: ChamberParticipationBenchmark | null;
  keyTexts: KeyTextVote[];
}

/**
 * Everything the overview reads beside the profile document, for the current DEPUTE or SENATEUR
 * mandate the page resolved. Null without one: nobody else gets the block, and costs no read.
 */
export async function loadParliamentaryOverview(input: {
  politicianId: string;
  mandate: { type: string; startDate: Date | string; endDate: Date | string | null } | undefined;
}): Promise<ParliamentaryOverviewData | null> {
  const { mandate } = input;
  if (!mandate || (mandate.type !== "DEPUTE" && mandate.type !== "SENATEUR")) return null;
  const mandateStart = new Date(mandate.startDate);
  if (!Number.isFinite(mandateStart.getTime())) return null;
  const chamber: ParliamentaryChamber = mandate.type === "DEPUTE" ? "AN" : "SENAT";
  const sinceIso = mandateStart.toISOString();
  const untilIso = mandate.endDate ? new Date(mandate.endDate).toISOString() : null;

  const [benchmark, keyTexts] = await Promise.all([
    chamber === "AN" ? getAnParticipationBenchmark(sinceIso, untilIso) : null,
    getPoliticianKeyTexts(input.politicianId, chamber, sinceIso),
  ]);
  return { chamber, mandateStart, benchmark, keyTexts };
}
