/**
 * Pure rules of the link between two positions of one candidacy. Values in, values out: the writes
 * live in `src/services/measures/position-links.ts`, the public read in
 * `src/lib/data/measure-other-positions.ts`.
 */

/** The pair is symmetric and stored once: the smaller id always comes first. */
export function orderMeasurePair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

export type PositionLinkSides = {
  firstMeasureId: string;
  secondMeasureId: string;
  firstRevisionId: string;
  secondRevisionId: string;
};

/** The link seen from one of its two measures. */
export function linkSeenFrom(
  link: PositionLinkSides,
  measureId: string
): { revisionId: string; otherMeasureId: string; otherRevisionId: string } {
  return link.firstMeasureId === measureId
    ? {
        revisionId: link.firstRevisionId,
        otherMeasureId: link.secondMeasureId,
        otherRevisionId: link.secondRevisionId,
      }
    : {
        revisionId: link.secondRevisionId,
        otherMeasureId: link.firstMeasureId,
        otherRevisionId: link.firstRevisionId,
      };
}
