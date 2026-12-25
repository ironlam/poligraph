import { db } from "@/lib/db";
import { linkSeenFrom } from "@/lib/measures/position-links";
import { candidacyMeasureIdsMatching } from "@/lib/search/scopes/measures";

const SEARCH_RESULT_LIMIT = 20;
/** Links are written by hand, a handful per measure at most. */
const LINK_LIMIT = 50;

const measureSelect = {
  id: true,
  theme: true,
  attribution: true,
  publicationStatus: true,
  withdrawnAt: true,
  publishedRevisionId: true,
  publishedRevision: { select: { text: true, validFrom: true } },
} as const;

/** What a reviewer can still link to: published, not withdrawn, with a public wording. */
export type LinkableMeasure = {
  id: string;
  revisionId: string;
  text: string;
  validFrom: Date;
  theme: Awaited<ReturnType<typeof readMeasures>>[number]["theme"];
  attribution: Awaited<ReturnType<typeof readMeasures>>[number]["attribution"];
};

function readMeasures(ids: string[]) {
  return db.measure.findMany({ where: { id: { in: ids } }, select: measureSelect });
}

/**
 * The « autre position » links of a measure, for the admin. A link the public no longer sees is
 * kept and named here: `CURRENT` is shown, `REWORDED` waits for a confirmation, `HIDDEN` involves a
 * measure that is no longer public.
 */
export async function getPositionLinksForModeration(
  measureId: string,
  publishedRevisionId: string | null
) {
  const links = await db.measurePositionLink.findMany({
    where: { OR: [{ firstMeasureId: measureId }, { secondMeasureId: measureId }] },
    orderBy: { checkedAt: "desc" },
    take: LINK_LIMIT,
  });
  if (links.length === 0) return [];

  const seen = links.map((link) => ({ link, ...linkSeenFrom(link, measureId) }));
  const others = new Map(
    (await readMeasures(seen.map((item) => item.otherMeasureId))).map((m) => [m.id, m])
  );

  return seen.flatMap(({ link, revisionId, otherMeasureId, otherRevisionId }) => {
    const other = others.get(otherMeasureId);
    if (!other) return [];
    const otherIsPublic = other.publicationStatus === "PUBLISHED" && other.withdrawnAt === null;
    const state =
      !otherIsPublic || !other.publishedRevision
        ? ("HIDDEN" as const)
        : revisionId === publishedRevisionId && otherRevisionId === other.publishedRevisionId
          ? ("CURRENT" as const)
          : ("REWORDED" as const);
    return [
      {
        id: link.id,
        state,
        rationale: link.rationale,
        checkedAt: link.checkedAt,
        otherMeasureId,
        otherRevisionId: other.publishedRevisionId,
        otherText: other.publishedRevision?.text ?? null,
        otherValidFrom: other.publishedRevision?.validFrom ?? null,
      },
    ];
  });
}

/** Published measures of the same candidacy matching the words typed, minus itself and those already linked. */
export async function searchLinkableMeasures(input: {
  measureId: string;
  candidacyId: string;
  search: string;
}): Promise<{ results: LinkableMeasure[]; total: number }> {
  const { measureId } = input;
  const [matching, links] = await Promise.all([
    candidacyMeasureIdsMatching(input.candidacyId, input.search),
    db.measurePositionLink.findMany({
      where: { OR: [{ firstMeasureId: measureId }, { secondMeasureId: measureId }] },
      select: { firstMeasureId: true, secondMeasureId: true },
      take: LINK_LIMIT,
    }),
  ]);
  const excluded = new Set([
    measureId,
    ...links.flatMap((link) => [link.firstMeasureId, link.secondMeasureId]),
  ]);
  const ids = (matching ?? []).filter((id) => !excluded.has(id));
  if (ids.length === 0) return { results: [], total: 0 };

  const rows = await db.measure.findMany({
    where: { id: { in: ids } },
    select: measureSelect,
    orderBy: [{ publishedRevision: { validFrom: "desc" } }, { id: "asc" }],
    take: SEARCH_RESULT_LIMIT,
  });
  return {
    results: rows.flatMap((row) =>
      row.publishedRevision && row.publishedRevisionId
        ? [
            {
              id: row.id,
              revisionId: row.publishedRevisionId,
              text: row.publishedRevision.text,
              validFrom: row.publishedRevision.validFrom,
              theme: row.theme,
              attribution: row.attribution,
            },
          ]
        : []
    ),
    total: ids.length,
  };
}
