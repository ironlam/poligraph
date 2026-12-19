/**
 * Official outcome of a budget text adopted without a vote of the Assemblée nationale (article
 * 49, alinéa 3, on the definitive reading), copied from the Assemblée's own announcement.
 *
 * The scrutins in the base cannot prove such an adoption alone: they do not say how many censure
 * motions answered the engagement, so a sync that brought only one of two would read as "every
 * motion rejected". The page states the adoption only when a text has an entry here and the base
 * holds exactly the number of rejected motions the announcement gives. Add an entry only from the
 * Assemblée's announcement for that text, one text at a time.
 */
// The config imports nothing from the rest of the code: the two texts are named here.
type BudgetTexte = "PLF" | "PLFSS";

export interface OfficialBudgetAdoption {
  texte: BudgetTexte;
  /** Budget year named by the text ("pour 2027"). */
  year: number;
  /** Censure motions the Assemblée voted on, and rejected, in answer to the engagement. */
  censureMotions: number;
  source: {
    label: string;
    url: string;
    /** Publication date, ISO. */
    publishedOn: string;
  };
}

export const BUDGET_OFFICIAL_ADOPTIONS: readonly OfficialBudgetAdoption[] = [
  {
    texte: "PLF",
    year: 2027,
    // Scrutins n° 10505 and n° 10506 of 2026-12-18.
    censureMotions: 2,
    source: {
      label:
        "Assemblée nationale, adoption du PLF 2027 après le rejet de deux motions de censure (lecture définitive)",
      url: "https://www.assemblee-nationale.fr/dyn/actualites-accueil-hub/adoption-du-plf-2027-apres-le-rejet-de-deux-motions-de-censure-deposees-suite-a-l-engagement-de-la-responsabilite-du-gouvernement-49-al.3-en-lec",
      publishedOn: "2026-12-18",
    },
  },
  {
    texte: "PLFSS",
    year: 2027,
    // Scrutins n° 10503 and n° 10504 of 2026-12-18.
    censureMotions: 2,
    source: {
      label:
        "Assemblée nationale, adoption du PLFSS 2027 après le rejet de deux motions de censure (lecture définitive)",
      url: "https://www.assemblee-nationale.fr/dyn/en/actualites-accueil-hub/adoption-du-plfss-2027-apres-le-rejet-de-deux-motions-de-censure-deposees-suite-a-l-engagement-de-la-responsabilite-du-gouvernement-49-al.3-en-l",
      publishedOn: "2026-12-18",
    },
  },
];

export function officialBudgetAdoption(
  texte: BudgetTexte,
  year: number
): OfficialBudgetAdoption | null {
  return BUDGET_OFFICIAL_ADOPTIONS.find((a) => a.texte === texte && a.year === year) ?? null;
}
