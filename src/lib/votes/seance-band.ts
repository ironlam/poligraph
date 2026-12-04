/**
 * « Ce vote dans la séance »: the public scrutins of the same dossier in the same sitting, one box
 * per scrutin, in official order (`sequence`, never `votingDate` alone).
 *
 * Up to BAND_FULL_MAX scrutins the band shows them all; beyond, a window of BAND_WINDOW_SIDE on each
 * side of this vote, with a link to the day archive for the rest. Previous and next are read on the
 * whole sitting, not on the window.
 */

export const BAND_FULL_MAX = 40;
export const BAND_WINDOW_SIDE = 10;

const LATIN_SUFFIXES =
  "bis|ter|quater|quinquies|sexies|septies|octies|nonies|novies|decies|undecies|duodecies|terdecies|quaterdecies|quindecies|sexdecies|septdecies|octodecies|novodecies|vicies";

export interface BandScrutin {
  id: string;
  slug: string | null;
  sequence: number;
  result: "ADOPTED" | "REJECTED";
  title: string;
}

export interface BandItem {
  id: string;
  href: string;
  sequence: number;
  adopted: boolean;
  isCurrent: boolean;
  /** Short subject: « amendement n° 72 », « article 3 », « ensemble du texte ». */
  subject: string;
  ariaLabel: string;
}

export interface SeanceBandView {
  items: BandItem[];
  total: number;
  adopted: number;
  rejected: number;
  /** True when `items` is a window of the sitting, not all of it. */
  windowed: boolean;
  /** 1-based rank of this vote in the sitting. */
  rank: number;
  first: BandItem;
  previous: BandItem | null;
  next: BandItem | null;
}

/** Subject of a scrutin from its official AN or Sénat title, kept short for a label. */
export function scrutinSubject(title: string): string {
  const t = title.replace(/[’]/g, "'").replace(/\s+/g, " ").trim();
  const amendment =
    /\b(sous-amendement|amendements? identiques|amendement)s?\s+n[°o]s?\s*([^,]+?)(?=\s+(?:de|du|des|d'|à|au|aux|après|avant|portant|et|rectifié)\b|[,.(]|$)/i.exec(
      t
    );
  if (amendment) {
    const kind = amendment[1]!.toLowerCase();
    const number = amendment[2]!.trim();
    const rest = t.slice(amendment.index + amendment[0].length);
    return `${kind} n° ${number}${/^\s*(rectifié|\(rect\.\))/i.test(rest) ? " rectifié" : ""}`;
  }
  if (/^(l'|le |la )?ensemble\b/i.test(t) || /\bl'ensemble d/i.test(t)) return "ensemble du texte";
  // Latin suffixes name distinct articles: « premier bis » and « 42 sexies » are not « premier »
  // and « 42 ».
  const article = new RegExp(
    `\\bl'article\\s+((?:premier|liminaire|\\d+[a-z]*)(?:\\s+(?:${LATIN_SUFFIXES}))?)`,
    "i"
  ).exec(t);
  if (article && /^(l'|sur l')article/i.test(t)) return `article ${article[1]!.toLowerCase()}`;
  const motion =
    /\bmotion (de rejet préalable|de censure|de renvoi en commission|référendaire)/i.exec(t);
  if (motion) return `motion ${motion[1]!.toLowerCase()}`;
  const head = t.replace(/^(l'|le |la |les )/i, "");
  return head.length > 60 ? `${head.slice(0, 57).trimEnd()}…` : head;
}

export function buildSeanceBand(
  rows: BandScrutin[],
  currentId: string,
  hrefOf: (row: BandScrutin) => string
): SeanceBandView | null {
  const sorted = [...rows].sort((a, b) => a.sequence - b.sequence);
  const index = sorted.findIndex((r) => r.id === currentId);
  // A band of one box says nothing: the page only shows it with at least one other scrutin.
  if (index === -1 || sorted.length < 2) return null;

  const all: BandItem[] = sorted.map((r) => {
    const isCurrent = r.id === currentId;
    const adopted = r.result === "ADOPTED";
    const subject = scrutinSubject(r.title);
    return {
      id: r.id,
      href: hrefOf(r),
      sequence: r.sequence,
      adopted,
      isCurrent,
      subject,
      ariaLabel: `Scrutin n° ${r.sequence}, ${subject}, ${adopted ? "adopté" : "rejeté"}${isCurrent ? ", ce vote" : ""}`,
    };
  });

  const windowed = all.length > BAND_FULL_MAX;
  const items = windowed
    ? all.slice(Math.max(0, index - BAND_WINDOW_SIDE), index + BAND_WINDOW_SIDE + 1)
    : all;
  const adopted = all.filter((i) => i.adopted).length;

  return {
    items,
    total: all.length,
    adopted,
    rejected: all.length - adopted,
    windowed,
    rank: index + 1,
    first: all[0]!,
    previous: all[index - 1] ?? null,
    next: all[index + 1] ?? null,
  };
}
