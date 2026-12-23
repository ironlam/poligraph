import type { MandateType } from "@/generated/prisma";
import {
  ASSET_ACCESS_LABELS,
  HATVP_OBLIGATIONS,
  type AssetDeclarationAccess,
} from "@/config/hatvp-obligations";
import { groupDeclarationLinks, type DeclarationInput } from "@/lib/declarations/declaration-links";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";

/**
 * « Patrimoine et intérêts des candidats » : what the HATVP has published for each candidacy, and
 * what each candidate's current mandates oblige them to declare.
 *
 * One template for every candidacy, and three things the page never does:
 * - no amount: a figure quoted by the press is not a declaration, and none is stored here;
 * - no ranking: candidacies stay in the order of the field, by surname;
 * - no content of a parliamentarian's asset declaration. It is open to consultation in the
 *   prefecture only (code électoral, art. LO 135-2): the page says that it exists and links
 *   nothing.
 */
export const PRESIDENTIAL_HATVP_DECLARATIONS_PATH = `/elections/${PRESIDENTIELLE_2027_SLUG}/patrimoine-et-interets`;

/**
 * The official calendar, from the HATVP (« Présidentielle 2027 : le rôle de la Haute Autorité »,
 * 17 November 2026): the candidates' declarations are published at least fifteen days before the
 * first round. The first round is held on Sunday 11 April 2027, a week earlier than first set
 * (announced by the Élysée on 23 December 2026).
 */
export const PRESIDENTIAL_2027_FIRST_ROUND = new Date(Date.UTC(2027, 3, 11));
const HATVP_PUBLICATION_DAYS_BEFORE_FIRST_ROUND = 15;
export const PRESIDENTIAL_2027_DECLARATIONS_DEADLINE = new Date(
  PRESIDENTIAL_2027_FIRST_ROUND.getTime() - HATVP_PUBLICATION_DAYS_BEFORE_FIRST_ROUND * 86_400_000
);
export const HATVP_PRESIDENTIAL_ROLE_URL =
  "https://www.hatvp.fr/presse/presidentielle-2027-le-role-de-la-haute-autorite/";

/**
 * The HATVP dataset of the 2022 candidates' declarations, archived on data.gouv.fr on
 * 2025-11-14. Its description states that the declarations stayed public until the results were
 * proclaimed, and that only the elected candidate's are kept: Poligraph cites the rule and links
 * no 2022 declaration of a candidate who was not elected.
 */
export const HATVP_PRESIDENTIAL_2022_DATASET_URL =
  "https://www.data.gouv.fr/datasets/declarations-des-candidats-a-lelection-presidentielle-2022";

export type CandidateDeclarationLine = {
  id: string;
  label: string;
  year: number;
  /** The published document, or null when the declaration is not published online. */
  url: string | null;
  /** Day the HATVP was found to no longer publish the declaration, null while it does. */
  unpublishedAt: Date | null;
};

/**
 * A declaration the HATVP lists as filed and awaiting online publication: the latest deposit day
 * of its kind, and nothing else. Never a published declaration, never counted as one.
 */
export type CandidatePendingLine = {
  /** One line per kind (interests, then each asset kind), the key of the list. */
  type: string;
  label: string;
  depositedAt: Date;
};

export type PendingDeclarationInput = { type: string; depositedAt: Date; hatvpUrl: string };

export type CandidateObligation = {
  /** Mandate wording, one per kind: two ministries are one obligation. */
  label: string;
  assets: AssetDeclarationAccess;
  assetsLabel: string;
  condition: string | null;
};

export type CandidateDeclarations = {
  interests: CandidateDeclarationLine[];
  assets: CandidateDeclarationLine[];
  pending: CandidatePendingLine[];
  /** The candidate's page on hatvp.fr, null when the HATVP lists nothing we hold. */
  hatvpUrl: string | null;
  obligations: CandidateObligation[];
};

const ASSET_LABELS: Record<string, string> = {
  PATRIMOINE_DEBUT_MANDAT: "Patrimoine, début de mandat",
  PATRIMOINE_MODIFICATION: "Patrimoine, modification",
  PATRIMOINE_FIN_MANDAT: "Patrimoine, fin de mandat",
};

/**
 * Obligations a candidate's current mandates carry, in the order of the table and without
 * repeats. A mandate the table does not know adds nothing: the page states what the law attaches
 * to a mandate, never a guess.
 */
export function declarativeObligations(
  mandateTypes: readonly MandateType[]
): CandidateObligation[] {
  const held = new Set(mandateTypes);
  const seen = new Set<string>();
  const obligations: CandidateObligation[] = [];
  for (const [type, obligation] of Object.entries(HATVP_OBLIGATIONS)) {
    if (!held.has(type as MandateType) || seen.has(obligation.label)) continue;
    seen.add(obligation.label);
    obligations.push({
      label: obligation.label,
      assets: obligation.assets,
      assetsLabel: ASSET_ACCESS_LABELS[obligation.assets],
      condition: obligation.condition ?? null,
    });
  }
  return obligations;
}

const PENDING_ORDER = [
  "INTERETS",
  "PATRIMOINE_DEBUT_MANDAT",
  "PATRIMOINE_MODIFICATION",
  "PATRIMOINE_FIN_MANDAT",
];

/** The latest filing of each kind, interests first: a reader needs the last deposit, not each. */
export function pendingLines(pending: readonly PendingDeclarationInput[]): CandidatePendingLine[] {
  const latest = new Map<string, Date>();
  for (const { type, depositedAt } of pending) {
    const known = latest.get(type);
    if (!known || depositedAt > known) latest.set(type, depositedAt);
  }
  return PENDING_ORDER.flatMap((type) => {
    const depositedAt = latest.get(type);
    if (!depositedAt) return [];
    const label = type === "INTERETS" ? "Intérêts et activités" : ASSET_LABELS[type]!;
    return [{ type, label, depositedAt }];
  });
}

/**
 * The same shape for every candidate. Links go through `groupDeclarationLinks`, the one rule
 * that decides whether an asset declaration has a document to open.
 */
export function buildCandidateDeclarations(
  declarations: readonly DeclarationInput[],
  currentMandateTypes: readonly MandateType[],
  pending: readonly PendingDeclarationInput[] = []
): CandidateDeclarations {
  const grouped = groupDeclarationLinks([...declarations]);
  const typeById = new Map(declarations.map((declaration) => [declaration.id, declaration.type]));
  return {
    interests: grouped.interets.map(({ id, year, url, unpublishedAt }) => ({
      id,
      label: "Intérêts et activités",
      year,
      url,
      unpublishedAt,
    })),
    assets: grouped.patrimoine.map(({ id, year, url, unpublishedAt }) => ({
      id,
      label: ASSET_LABELS[typeById.get(id) ?? ""] ?? "Patrimoine",
      year,
      url,
      unpublishedAt,
    })),
    pending: pendingLines(pending),
    hatvpUrl: declarations[0]?.hatvpUrl ?? pending[0]?.hatvpUrl ?? null,
    obligations: declarativeObligations(currentMandateTypes),
  };
}

export type DeclarationTotals = {
  candidacies: number;
  withDeclaration: number;
  declarations: number;
};

export function summarizeCandidateDeclarations(
  rows: ReadonlyArray<Pick<CandidateDeclarations, "interests" | "assets">>
): DeclarationTotals {
  let withDeclaration = 0;
  let declarations = 0;
  for (const row of rows) {
    // A declaration the HATVP has withdrawn stays on the page, dated, but is not counted as published.
    const count = [...row.interests, ...row.assets].filter(
      (line) => line.unpublishedAt === null
    ).length;
    declarations += count;
    if (count > 0) withDeclaration++;
  }
  return { candidacies: rows.length, withDeclaration, declarations };
}

/** The numeric description of the page: counts only, read from the same rows as the list. */
export function declarationsPageDescription(totals: DeclarationTotals): string {
  const candidacies = `${totals.candidacies} ${totals.candidacies > 1 ? "candidatures" : "candidature"}`;
  const published =
    totals.declarations > 1
      ? `${totals.declarations} déclarations publiées`
      : `${totals.declarations} déclaration publiée`;
  return `${candidacies} à la présidentielle 2027, ${published} par la HATVP pour ${totals.withDeclaration} d'entre elles. Pour chacune : les déclarations d'intérêts et de patrimoine, leur lien officiel et les obligations liées aux mandats en cours. Sans montant ni classement.`;
}

/**
 * Where a surface about someone's finances links: the row of the first person concerned who is
 * on the page, or null when none is. One rule for the fact-check and for the landing, so neither
 * links a reader to a page that does not mention the person.
 */
export function candidatesDeclarationsHref(
  politicianSlugs: readonly string[],
  candidates: ReadonlyArray<{ slug: string | null }>
): string | null {
  const listed = new Set(candidates.map((candidate) => candidate.slug));
  const slug = politicianSlugs.find((candidate) => listed.has(candidate));
  return slug ? `${PRESIDENTIAL_HATVP_DECLARATIONS_PATH}#${slug}` : null;
}
