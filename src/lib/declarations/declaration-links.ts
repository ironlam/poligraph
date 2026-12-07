export type DeclarationInput = {
  id: string;
  type: string;
  year: number;
  hatvpUrl: string;
  pdfUrl: string | null;
  /** Day a sync found the declaration gone from the HATVP's published list, when it did. */
  unpublishedAt?: Date | string | null;
};
export type DeclarationLink = {
  id: string;
  /** Null when the document is not published online: there is nothing to open. */
  url: string | null;
  /**
   * Set when the HATVP no longer publishes the declaration. It stays listed, dated, with no
   * link: the document may be gone, and a dead link is not offered.
   */
  unpublishedAt: Date | null;
  label: string;
  year: number;
  isMostRecentYear: boolean;
};

// Explicit, deterministic order for same-year documents (the model has no
// sub-year date). Mandate life-cycle order.
const TYPE_RANK: Record<string, number> = {
  INTERETS: 0,
  PATRIMOINE_DEBUT_MANDAT: 0,
  PATRIMOINE_MODIFICATION: 1,
  PATRIMOINE_FIN_MANDAT: 2,
};
const PATRIMOINE_LABEL: Record<string, string> = {
  PATRIMOINE_DEBUT_MANDAT: "Début mandat",
  PATRIMOINE_MODIFICATION: "Modification",
  PATRIMOINE_FIN_MANDAT: "Fin mandat",
};

function withdrawalDate(d: DeclarationInput): Date | null {
  return d.unpublishedAt ? new Date(d.unpublishedAt) : null;
}

function sortGroup(arr: DeclarationInput[]): DeclarationInput[] {
  return [...arr].sort(
    (a, b) => b.year - a.year || (TYPE_RANK[a.type] ?? 9) - (TYPE_RANK[b.type] ?? 9)
  );
}
function maxYear(arr: DeclarationInput[]): number | null {
  return arr.length ? Math.max(...arr.map((d) => d.year)) : null;
}

export function groupDeclarationLinks(declarations: DeclarationInput[]): {
  interets: DeclarationLink[];
  patrimoine: DeclarationLink[];
} {
  const interetsRaw = declarations.filter((d) => d.type === "INTERETS");
  const patrimoineRaw = declarations.filter((d) => d.type.startsWith("PATRIMOINE_"));
  const iMax = maxYear(interetsRaw);
  const pMax = maxYear(patrimoineRaw);
  const interets = sortGroup(interetsRaw).map((d) => ({
    id: d.id,
    url: d.unpublishedAt ? null : (d.pdfUrl ?? d.hatvpUrl),
    unpublishedAt: withdrawalDate(d),
    label: `Intérêts ${d.year}`,
    year: d.year,
    isMostRecentYear: d.year === iMax,
  }));
  // The HATVP open data lists a file name for asset declarations, but parliamentarians' ones are
  // only open to consultation in the prefecture: the PDF URL answers 404 (0 of 64 sampled on
  // 2026-11-29, deputies, senators, MEPs and former ministers). No link rather than a dead one.
  // The President's is published: HATVP names that file "...-president.pdf".
  const patrimoine = sortGroup(patrimoineRaw).map((d) => ({
    id: d.id,
    url: !d.unpublishedAt && d.pdfUrl?.endsWith("-president.pdf") ? d.pdfUrl : null,
    unpublishedAt: withdrawalDate(d),
    label: `${PATRIMOINE_LABEL[d.type] ?? d.type} ${d.year}`,
    year: d.year,
    isMostRecentYear: d.year === pMax,
  }));
  return { interets, patrimoine };
}

const WITHDRAWAL_DAY = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** The one wording for a declaration the HATVP has withdrawn, with the day it was noticed. */
export function unpublishedLabel(unpublishedAt: Date): string {
  return `n'est plus publiée par la HATVP (constaté le ${WITHDRAWAL_DAY.format(unpublishedAt)})`;
}
