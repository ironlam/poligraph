/**
 * Sentence shown under the title of the convictions list.
 *
 * A party filter keeps a conviction when the person belongs to the party today OR belonged to
 * it at the time of the facts. The total alone then reads as "facts committed under this
 * label", which is wrong for a person who joined later. The share recorded under another
 * party at the time of the facts is therefore spelled out next to each total.
 */
export interface CondamnationCountSummaryInput {
  totalDefinitif: number;
  totalPrononce: number;
  /** Among `totalDefinitif`, convictions recorded under another party at the time of the facts. */
  otherPartyDefinitif?: number;
  /** Among `totalPrononce`, convictions recorded under another party at the time of the facts. */
  otherPartyPrononce?: number;
}

export const EMPTY_CONDAMNATION_SUMMARY = "Aucune décision ne correspond à ces filtres.";

function plural(count: number): string {
  if (count === 1) return "";
  return "s";
}

function otherPartyShare(count: number | undefined, total: number): string {
  if (!count || count <= 0) return "";
  // A share can never exceed its total: a stale cache entry must not print "dont 3" under "2".
  const bounded = Math.min(count, total);
  return `, dont ${bounded} rattachée${plural(bounded)} à un autre parti au moment des faits`;
}

export function buildCondamnationCountSummary(input: CondamnationCountSummaryInput): string {
  const { totalDefinitif, totalPrononce, otherPartyDefinitif, otherPartyPrononce } = input;
  const parts: string[] = [];

  if (totalDefinitif > 0) {
    parts.push(
      `${totalDefinitif} condamnation${plural(totalDefinitif)} définitive${plural(totalDefinitif)}` +
        otherPartyShare(otherPartyDefinitif, totalDefinitif)
    );
  }
  if (totalPrononce > 0) {
    parts.push(
      `${totalPrononce} en première instance ou en appel` +
        otherPartyShare(otherPartyPrononce, totalPrononce)
    );
  }

  if (parts.length === 0) return EMPTY_CONDAMNATION_SUMMARY;
  return parts.join(" · ");
}
