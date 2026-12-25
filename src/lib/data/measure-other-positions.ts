import "server-only";

import type { MeasureAttribution, MeasureSourceKind } from "@/generated/prisma";
import { db } from "@/lib/db";
import { linkSeenFrom } from "@/lib/measures/position-links";
import { PUBLIC_PRESIDENTIAL_MEASURE_WHERE } from "@/lib/presidentielle/publication";

/**
 * Most positions shown on one measure page. A link is written by hand and a candidate rarely holds
 * three wordings on one subject (five known pairs over 8,000 measures on 2026-12-25): past this
 * bound the measures need new revisions, not a longer list.
 */
const MAX_OTHER_POSITIONS = 6;

export type MeasureOtherPosition = {
  slug: string;
  text: string;
  /** When the candidate's wording applies, not when Poligraph published it. */
  validFrom: Date;
  attribution: MeasureAttribution;
  programLabel: string | null;
  checkedAt: Date;
  source: {
    sourceKind: MeasureSourceKind;
    url: string;
    page: string | null;
    startAtSeconds: number | null;
  };
};

/**
 * The reviewed « autre position » links of a measure. A link shows only while BOTH measures still
 * carry the wording the reviewer read, and only if the other measure is itself public.
 *
 * `linkedMeasureIds` lists every linked measure, hidden ones included: the caller tags its cache
 * entry with them, so rewording or publishing the other side refreshes this page.
 */
export async function getMeasureOtherPositions(
  measureId: string,
  publishedRevisionId: string
): Promise<{ positions: MeasureOtherPosition[]; linkedMeasureIds: string[] }> {
  const links = await db.measurePositionLink.findMany({
    where: { OR: [{ firstMeasureId: measureId }, { secondMeasureId: measureId }] },
    orderBy: { checkedAt: "desc" },
    take: MAX_OTHER_POSITIONS,
    select: {
      firstMeasureId: true,
      secondMeasureId: true,
      firstRevisionId: true,
      secondRevisionId: true,
      checkedAt: true,
    },
  });
  if (links.length === 0) return { positions: [], linkedMeasureIds: [] };

  const seen = links.map((link) => ({
    ...linkSeenFrom(link, measureId),
    checkedAt: link.checkedAt,
  }));
  const linkedMeasureIds = seen.map((link) => link.otherMeasureId);
  const current = seen.filter((link) => link.revisionId === publishedRevisionId);
  if (current.length === 0) return { positions: [], linkedMeasureIds };

  const measures = await db.measure.findMany({
    where: {
      ...PUBLIC_PRESIDENTIAL_MEASURE_WHERE,
      id: { in: current.map((link) => link.otherMeasureId) },
    },
    select: {
      id: true,
      slug: true,
      attribution: true,
      publishedRevisionId: true,
      programEdition: { select: { label: true, publicationStatus: true } },
      publishedRevision: {
        select: {
          text: true,
          validFrom: true,
          sources: {
            orderBy: [{ tier: "asc" }, { publishedAt: "asc" }],
            take: 1,
            select: { sourceKind: true, url: true, page: true, startAtSeconds: true },
          },
        },
      },
    },
  });
  const measureById = new Map(measures.map((measure) => [measure.id, measure]));

  const positions = current
    .flatMap((link) => {
      const other = measureById.get(link.otherMeasureId);
      const revision = other?.publishedRevision;
      const source = revision?.sources[0];
      if (!other || !revision || !source) return [];
      if (other.publishedRevisionId !== link.otherRevisionId) return [];
      return [
        {
          slug: other.slug,
          text: revision.text,
          validFrom: revision.validFrom,
          attribution: other.attribution,
          programLabel:
            other.programEdition?.publicationStatus === "PUBLISHED"
              ? other.programEdition.label
              : null,
          checkedAt: link.checkedAt,
          source,
        },
      ];
    })
    // By date, the only order that carries no editorial ranking.
    .sort((a, b) => b.validFrom.getTime() - a.validFrom.getTime());

  return { positions, linkedMeasureIds };
}
