export type PluralityPosition = "POUR" | "CONTRE" | "ABSTENTION";

/**
 * Position qui réunit strictement le plus de voix dans un décompte. `null` en cas d'égalité en
 * tête, y compris quand personne n'a voté.
 *
 * C'est la seule règle qui donne la position d'un groupe à partir de son décompte officiel. Le
 * champ `positionMajoritaire` de la source contredit ses propres voix sur une partie des scrutins
 * de la 17e législature (#1582) : il reste en base comme donnée source et ne s'affiche pas.
 */
export function pluralityPosition(counts: {
  forCount: number;
  againstCount: number;
  abstainCount: number;
}): PluralityPosition | null {
  const values: Array<[PluralityPosition, number]> = [
    ["POUR", counts.forCount],
    ["ABSTENTION", counts.abstainCount],
    ["CONTRE", counts.againstCount],
  ];
  const maximum = Math.max(...values.map(([, count]) => count));
  const leaders = values.filter(([, count]) => count === maximum);
  return leaders.length === 1 ? leaders[0]![0] : null;
}
