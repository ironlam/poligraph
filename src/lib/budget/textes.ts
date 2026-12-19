import { classifyScrutinTitle } from "@/lib/scrutin-type";

/**
 * Which scrutins count as a structuring vote of a budget, decided from the official title alone.
 *
 * The rule is closed and identical for every text, chamber and group: a scrutin is kept when its
 * title names the finance bill or the social security financing bill of a given year, and when it
 * is either a procedural motion on that text or a vote on one of its parts or on the whole. The
 * thousands of amendment and article scrutins of the same texts are left out. Nothing is selected
 * by hand, so no editorial choice decides which votes a deputy is shown on.
 */

export type BudgetTexte = "PLF" | "PLFSS";
export type BudgetEtape =
  | "MOTION"
  | "CENSURE_49_3"
  | "PARTIE_1"
  | "PARTIE_2"
  | "PARTIE_3"
  | "ENSEMBLE";

export interface BudgetScrutinKind {
  texte: BudgetTexte;
  /** Budget year named by the title ("pour 2027"), not the year of the vote. */
  year: number;
  etape: BudgetEtape;
}

/** Year the dossier page presents. One page, one budget: older years stay reachable by search. */
export const BUDGET_YEAR = 2027;

/** Fragment of the official title that names each text, without its year. */
export const BUDGET_TITLE_FRAGMENTS: Record<BudgetTexte, string> = {
  PLF: "projet de loi de finances pour",
  PLFSS: "projet de loi de financement de la sécurité sociale pour",
};

// "\s+" rather than a space: the AN writes "financement  de la sécurité sociale" in some titles.
const TEXTE_PATTERNS: Array<[BudgetTexte, RegExp]> = [
  ["PLF", /projet\s+de\s+loi\s+de\s+finances\s+pour\s+(\d{4})/i],
  [
    "PLFSS",
    /projet\s+de\s+loi\s+de\s+financement\s+de\s+la\s+sécurité\s+sociale\s+pour\s+(\d{4})/i,
  ],
];

function etapeOf(title: string, type: "MOTION" | "FINAL"): BudgetEtape {
  if (type === "MOTION") return "MOTION";
  // A part is tested before the whole: the Sénat writes "l'ensemble de la première partie".
  if (/première\s+partie/i.test(title)) return "PARTIE_1";
  if (/(?:deuxième|seconde)\s+partie/i.test(title)) return "PARTIE_2";
  if (/troisième\s+partie/i.test(title)) return "PARTIE_3";
  return "ENSEMBLE";
}

/**
 * Null for every scrutin that is not a structuring vote of a yearly budget text. The amending
 * and end-of-year finance bills ("rectificative", "de fin de gestion") do not match the fragments
 * and are left out: they change a budget already voted.
 */
export function classifyBudgetScrutin(title: string): BudgetScrutinKind | null {
  const type = classifyScrutinTitle(title);
  if (type !== "MOTION" && type !== "FINAL") return null;
  for (const [texte, pattern] of TEXTE_PATTERNS) {
    const match = pattern.exec(title);
    if (match) return { texte, year: Number(match[1]), etape: etapeOf(title, type) };
  }
  return null;
}

const CENSURE_49_3_RE = /motion de censure.*article 49, alinéa 3/i;

/** A censure motion filed after the Government engaged its responsibility (article 49.3). */
export function isCensure49_3Title(title: string): boolean {
  return CENSURE_49_3_RE.test(title);
}

const ENGAGEMENT_RE = /^engagement de la responsabilité du gouvernement/i;

/** Title of the dossier the AN opens when the Government engages its responsibility (49.3). */
export function isEngagementTitle(title: string | null | undefined): title is string {
  return !!title && ENGAGEMENT_RE.test(title);
}

/**
 * The engagement bears on the definitive reading: the Assemblée has the last word there
 * (Constitution, article 45), so once every censure motion is rejected the text is adopted by
 * Parliament. An engagement on a part, or in an earlier reading, does not end the procedure.
 */
export function isDefinitiveReadingEngagement(title: string | null | undefined): title is string {
  return isEngagementTitle(title) && /lecture\s+définitive/i.test(title);
}

/**
 * Same rule as `classifyBudgetScrutin`, plus the 49-3 censure motions: their title never names
 * the text, so the engagement the AN attaches them to gives it, or failing that the dossier they
 * are linked to. No other scrutin is classified this way, which keeps the amendment and article
 * votes out.
 */
export function classifyBudgetScrutinInDossier(
  title: string,
  dossierTitle: string | null,
  engagementTitle: string | null = null
): BudgetScrutinKind | null {
  const byTitle = classifyBudgetScrutin(title);
  if (byTitle) return byTitle;
  if (!isCensure49_3Title(title)) return null;
  const named = isEngagementTitle(engagementTitle) ? engagementTitle : dossierTitle;
  const dossier = named ? classifyBudgetDossier(named) : null;
  return dossier ? { ...dossier, etape: "CENSURE_49_3" } : null;
}

const REJECTING_MOTION_RE = new RegExp(
  "question\\s+préalable|rejet\\s+préalable|exception\\s+d['\u2019]irrecevabilité",
  "i"
);

/**
 * A procedural motion whose adoption rejects the text in that chamber: "Adopté" on such a vote
 * reads as the opposite of what happened to the text. A referral to committee or a referendum
 * motion does not reject it.
 */
export function motionRejectsText(title: string): boolean {
  return REJECTING_MOTION_RE.test(title);
}

const CHAMBER_AS_AGENT = { AN: "l'Assemblée nationale", SENAT: "le Sénat" } as const;

/**
 * "texte rejeté par le Sénat" when the vote is an adopted motion that rejects the text, null for
 * every other vote. Written next to the chamber's own result, never instead of it.
 */
export function textRejectedByMotion(decision: {
  etape: BudgetEtape;
  result: "ADOPTED" | "REJECTED";
  title: string;
  chamber: keyof typeof CHAMBER_AS_AGENT;
}): string | null {
  if (decision.etape !== "MOTION" || decision.result !== "ADOPTED") return null;
  if (!motionRejectsText(decision.title)) return null;
  return `texte rejeté par ${CHAMBER_AS_AGENT[decision.chamber]}`;
}

/**
 * The budget text a legislative dossier carries, from its official title. Same fragments as the
 * scrutins: an amending or end-of-year finance bill does not match.
 */
export function classifyBudgetDossier(
  title: string
): Pick<BudgetScrutinKind, "texte" | "year"> | null {
  for (const [texte, pattern] of TEXTE_PATTERNS) {
    const match = pattern.exec(title);
    if (match) return { texte, year: Number(match[1]) };
  }
  return null;
}

export const BUDGET_TEXTE_LABELS: Record<BudgetTexte, string> = {
  PLF: "Budget de l'État",
  PLFSS: "Budget de la Sécurité sociale",
};

export const BUDGET_TEXTE_OFFICIAL_LABELS: Record<BudgetTexte, string> = {
  PLF: "projet de loi de finances",
  PLFSS: "projet de loi de financement de la sécurité sociale",
};

/**
 * What each part holds. The two texts do not number their parts the same way: the finance bill
 * has two (revenue, then spending), the social security bill has three since the organic law of
 * 14 March 2022 (current year, revenue of the coming year, spending of the coming year).
 */
const ETAPE_LABELS: Record<BudgetTexte, Record<BudgetEtape, string>> = {
  PLF: {
    MOTION: "Motion de procédure",
    CENSURE_49_3: "Motion de censure (49.3)",
    PARTIE_1: "Première partie : les recettes",
    PARTIE_2: "Seconde partie : les dépenses",
    PARTIE_3: "Troisième partie",
    ENSEMBLE: "Vote sur l'ensemble du texte",
  },
  PLFSS: {
    MOTION: "Motion de procédure",
    CENSURE_49_3: "Motion de censure (49.3)",
    PARTIE_1: "Première partie : l'année en cours",
    PARTIE_2: "Deuxième partie : les recettes",
    PARTIE_3: "Troisième partie : les dépenses",
    ENSEMBLE: "Vote sur l'ensemble du texte",
  },
};

const CENSURE_49_3_EXPLANATION =
  "Quand le Gouvernement engage sa responsabilité (article 49.3 de la Constitution), les députés peuvent déposer une motion de censure. Si elle est rejetée, le texte, ou la partie du texte sur laquelle le Gouvernement a engagé sa responsabilité, est considéré comme adopté sans vote. Pour être adoptée, elle doit réunir la majorité absolue des membres de l'Assemblée nationale.";

const ETAPE_EXPLANATIONS: Record<BudgetTexte, Record<BudgetEtape, string>> = {
  PLF: {
    MOTION:
      "Une motion de procédure propose d'écarter le texte avant d'en débattre. Si elle est adoptée, l'examen s'arrête dans cette chambre.",
    CENSURE_49_3: CENSURE_49_3_EXPLANATION,
    PARTIE_1:
      "La première partie d'une loi de finances autorise la perception des impôts et fixe l'équilibre général du budget de l'État. Elle doit être adoptée avant que les dépenses soient discutées.",
    PARTIE_2:
      "La seconde partie d'une loi de finances fixe les crédits de chaque politique publique de l'État.",
    PARTIE_3: "Ce vote porte sur une partie du texte.",
    ENSEMBLE:
      "Ce vote porte sur le texte entier, recettes et dépenses de l'État, tel qu'il ressort des débats de cette chambre.",
  },
  PLFSS: {
    MOTION:
      "Une motion de procédure propose d'écarter le texte avant d'en débattre. Si elle est adoptée, l'examen s'arrête dans cette chambre.",
    CENSURE_49_3: CENSURE_49_3_EXPLANATION,
    PARTIE_1:
      "La première partie d'une loi de financement de la sécurité sociale corrige les prévisions de l'année en cours.",
    PARTIE_2:
      "La deuxième partie d'une loi de financement de la sécurité sociale fixe les recettes et l'équilibre de l'année à venir.",
    PARTIE_3:
      "La troisième partie d'une loi de financement de la sécurité sociale fixe les dépenses de l'année à venir.",
    ENSEMBLE:
      "Ce vote porte sur le texte entier, recettes et dépenses de la Sécurité sociale, tel qu'il ressort des débats de cette chambre.",
  },
};

export function budgetEtapeLabel(kind: Pick<BudgetScrutinKind, "texte" | "etape">): string {
  return ETAPE_LABELS[kind.texte][kind.etape];
}

/** A sentence on the procedure, never on this vote: it says what such a vote decides in general. */
export function budgetEtapeExplanation(kind: Pick<BudgetScrutinKind, "texte" | "etape">): string {
  return ETAPE_EXPLANATIONS[kind.texte][kind.etape];
}

/** Official pages the explanations above were written from, shown with them. */
export const BUDGET_PROCEDURE_SOURCES = [
  {
    label: "Vie-publique : comment la LOLF organise le débat budgétaire",
    url: "https://www.vie-publique.fr/fiches/21911-comment-la-lolf-organise-t-elle-le-debat-budgetaire",
  },
  {
    label: "Assemblée nationale : l'examen des lois de finances (fiche n° 53)",
    url: "https://www.assemblee-nationale.fr/dyn/contenu/telechargement/629134/file/Fiche%2053%20-%20Examen%20LF.pdf",
  },
  {
    label: "Assemblée nationale : les lois de financement de la sécurité sociale (fiche n° 54)",
    url: "https://www.assemblee-nationale.fr/dyn/contenu/telechargement/629137/file/Fiche%2054%20-%20PLFSS.pdf",
  },
  {
    label: "Conseil constitutionnel : Constitution, articles 47 et 47-1 (délais d'examen)",
    url: "https://www.conseil-constitutionnel.fr/le-bloc-de-constitutionnalite/texte-integral-de-la-constitution-du-4-octobre-1958-en-vigueur",
  },
] as const;
