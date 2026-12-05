/**
 * National public finance figures shown on the budget and debt page.
 *
 * Each figure is copied from one official publication and carries what a reader needs to check it:
 * what it measures, the date or year it describes, whether it was observed or is a forecast, who
 * says it, and where. Nothing here is computed by Poligraph, and a figure is never shown without
 * its period and its source. Update a figure only from a newer release of the same series, and
 * change its period and source in the same edit.
 *
 * Releases to watch: Insee publishes the quarterly Maastricht debt about three months after the
 * end of each quarter; the Haut Conseil des finances publiques publishes an opinion with each
 * finance bill.
 */

export type FigureState = "CONSTATE" | "PREVISION";

export interface FigureSource {
  /** Publisher and document, as the reader will see it. */
  label: string;
  url: string;
  /** Publication date, ISO. */
  publishedOn: string;
}

export interface PublicFinanceFigure {
  id: string;
  label: string;
  /** Formatted in French, with its unit. */
  value: string;
  /** What date or year the value describes. */
  period: string;
  state: FigureState;
  /** Who states the value. Named on every forecast, so it never reads as a fact. */
  author: string;
  source: FigureSource;
}

export const FIGURE_STATE_LABELS: Record<FigureState, string> = {
  CONSTATE: "Constaté",
  PREVISION: "Prévision",
};

const INSEE_DEBT_Q2_2026: FigureSource = {
  label: "Insee, Informations rapides n° 239, dette trimestrielle de Maastricht",
  url: "https://www.insee.fr/fr/statistiques/9053525",
  publishedOn: "2026-09-29",
};

const HCFP_OPINION_2027: FigureSource = {
  label:
    "Haut Conseil des finances publiques, avis n° 2026-5 sur les projets de lois de finances et de financement de la sécurité sociale pour 2027",
  url: "https://www.hcfp.fr/sites/default/files/2026-10/Avis%20HCFP%202026-5%20-%20PLF-PLFSS%202027.pdf",
  publishedOn: "2026-09-25",
};

const DEBT_PERIOD = "Au 30 juin 2026";

export const PUBLIC_DEBT: PublicFinanceFigure = {
  id: "dette-publique",
  label: "Dette publique",
  value: "3 595,5 Md€",
  period: DEBT_PERIOD,
  state: "CONSTATE",
  author: "Insee",
  source: INSEE_DEBT_Q2_2026,
};

export const PUBLIC_DEBT_RATIO: PublicFinanceFigure = {
  id: "dette-publique-pib",
  label: "Dette publique rapportée au PIB",
  value: "119,0 % du PIB",
  period: DEBT_PERIOD,
  state: "CONSTATE",
  author: "Insee",
  source: INSEE_DEBT_Q2_2026,
};

export interface DebtComponent {
  id: string;
  label: string;
  /** Who is behind the label, in plain words. */
  detail: string;
  /** Billions of euros, as published. */
  amount: number;
}

/**
 * The four sub-sectors of the Maastricht debt, in the order Insee publishes them. Their sum is the
 * total above, to the rounding of the release (checked by the config test).
 */
export const PUBLIC_DEBT_COMPONENTS: DebtComponent[] = [
  {
    id: "etat",
    label: "État",
    detail: "Le budget voté chaque année dans la loi de finances.",
    amount: 2942.1,
  },
  {
    id: "securite-sociale",
    label: "Sécurité sociale",
    detail: "Les administrations de sécurité sociale, dont la Cades et l'Unédic.",
    amount: 309.4,
  },
  {
    id: "collectivites",
    label: "Collectivités locales",
    detail: "Communes, intercommunalités, départements et régions.",
    amount: 274.9,
  },
  {
    id: "odac",
    label: "Organismes divers d'administration centrale",
    detail: "Les opérateurs et agences qui dépendent de l'État.",
    amount: 69.2,
  },
];

export const PUBLIC_DEBT_TOTAL = 3595.5;

/** The Government's own forecasts for the budget year, as submitted to the Haut Conseil. */
export const BUDGET_FORECASTS: PublicFinanceFigure[] = [
  {
    id: "deficit-2026",
    label: "Déficit public",
    value: "5,4 % du PIB",
    period: "Année 2026",
    state: "PREVISION",
    author: "Gouvernement",
    source: HCFP_OPINION_2027,
  },
  {
    id: "deficit-2027",
    label: "Déficit public",
    value: "5,0 % du PIB",
    period: "Année 2027",
    state: "PREVISION",
    author: "Gouvernement",
    source: HCFP_OPINION_2027,
  },
  {
    id: "dette-2027",
    label: "Dette publique",
    value: "121,7 % du PIB",
    period: "Fin 2027",
    state: "PREVISION",
    author: "Gouvernement",
    source: HCFP_OPINION_2027,
  },
  {
    id: "interets-2027",
    label: "Intérêts de la dette",
    value: "91 Md€",
    period: "Année 2027",
    state: "PREVISION",
    author: "Gouvernement",
    source: HCFP_OPINION_2027,
  },
];

export const PUBLIC_FINANCE_SOURCES: FigureSource[] = [INSEE_DEBT_Q2_2026, HCFP_OPINION_2027];
