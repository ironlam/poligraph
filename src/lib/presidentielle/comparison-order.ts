/**
 * Which measures a subject comparison shows first, as a pure function.
 *
 * The comparison shows the same number of measures for every candidacy, so the choice of which
 * ones is an editorial act. It must be one rule, applied identically to everyone and stated on
 * the page, never a per-candidacy pick:
 *
 * 1. measures carrying a figure first, because two figures can be read against each other;
 * 2. then measures backed by a primary source (programme, proposals) before press reports;
 * 3. then the most recently sourced, the latest statement of the position;
 * 4. then the identifier, so two renders never disagree.
 */

export type RankableMeasure = {
  id: string;
  precision: string | null;
  sources: ReadonlyArray<{ tier: string; publishedAt: Date }>;
};

function latestSourceTime(measure: RankableMeasure): number {
  return measure.sources.reduce(
    (latest, source) => Math.max(latest, source.publishedAt.getTime()),
    0
  );
}

function rank(measure: RankableMeasure): [number, number, number] {
  return [
    Number(measure.precision !== "CHIFFREE"),
    Number(!measure.sources.some((source) => source.tier === "PRIMARY")),
    -latestSourceTime(measure),
  ];
}

export function orderComparisonMeasures<T extends RankableMeasure>(measures: readonly T[]): T[] {
  return measures
    .map((measure) => ({ measure, key: rank(measure) }))
    .sort(
      (a, b) =>
        a.key[0] - b.key[0] ||
        a.key[1] - b.key[1] ||
        a.key[2] - b.key[2] ||
        a.measure.id.localeCompare(b.measure.id)
    )
    .map(({ measure }) => measure);
}
