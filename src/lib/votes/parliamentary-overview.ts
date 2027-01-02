/**
 * Pure rules of the parliamentary overview shown at the top of a sitting parliamentarian's
 * profile: the mandate line, the chamber benchmark of the participation rate, and the
 * "grands textes" rows. No database, no network: the reads live in
 * `src/lib/data/parliamentary-overview.ts`.
 */
import { getDepartmentName } from "@/config/departments";
import type { GroupPosition, VotePosition } from "@/generated/prisma";

/**
 * Rows of the "grands textes" block. Bounded because the block sits above the profile tabs:
 * measured on 2027-01-01, 69 final votes of the 17th legislature carry the key-vote flag, one per
 * reading, about thirty distinct texts. Six rows keep the block inside the first two screens at
 * 390 px; the full list stays on the votes page.
 */
export const KEY_TEXTS_LIMIT = 6;

export type ParliamentaryChamber = "AN" | "SENAT";

export interface MandateLineInput {
  type: "DEPUTE" | "SENATEUR";
  civility: string | null;
  /** As stored by the syncs: "Val-de-Marne (10)" for a deputy, "Yvelines" or "... (Série 2)". */
  constituency: string | null;
  departmentCode: string | null;
  /** Stored title, the fallback when the constituency cannot be read. */
  title: string;
}

const DEPUTY_CONSTITUENCY = /^(.+?)\s*\((\d{1,2})\)\s*$/;
const SENATE_SERIES = /\s*\(Série \d\)\s*$/;

/**
 * "Députée de la 10e circonscription · Val-de-Marne (94)". The department is set apart rather
 * than joined by a preposition: French has no rule deriving "du", "de la" or "des" from the name
 * (see `department-prepositions.ts`), and the stored locative is a different case.
 */
export function parliamentaryMandateLine(input: MandateLineInput): string {
  const feminine = input.civility === "Mme";
  if (input.type === "DEPUTE") {
    const match = input.constituency?.match(DEPUTY_CONSTITUENCY);
    if (!match) return input.title;
    const [, departmentLabel, number] = match;
    const name = getDepartmentName(input.departmentCode) ?? departmentLabel!.trim();
    const code = input.departmentCode ? ` (${input.departmentCode})` : "";
    const ordinal = number === "1" ? "1re" : `${number}e`;
    return `${feminine ? "Députée" : "Député"} de la ${ordinal} circonscription · ${name}${code}`;
  }
  const constituency = input.constituency?.replace(SENATE_SERIES, "").trim();
  if (!constituency) return input.title;
  return `${feminine ? "Sénatrice" : "Sénateur"} · ${constituency}`;
}

/**
 * Share of the chamber's seats that cast a vote (for, against, abstention) on an average public
 * scrutin of the period. Same numerator as the individual rate, read from the official totals of
 * each scrutin, over every seat: a vacant seat counts as not voting, so the benchmark runs a
 * little low during vacancies. Null when the period holds no scrutin.
 */
export function chamberParticipationAverage(
  expressedVotes: number,
  scrutinCount: number,
  seats: number
): number | null {
  if (scrutinCount <= 0 || seats <= 0) return null;
  return Math.round((expressedVotes / (scrutinCount * seats)) * 100);
}

export type KeyTextPosition = VotePosition;
export type GroupPositionValue = GroupPosition;

/**
 * Whether the person voted as the majority of their group. Null when there is nothing to
 * compare: no vote recorded, a non-voting row, or no reliable group position for the scrutin.
 */
export function groupAgreement(
  position: KeyTextPosition | null,
  groupPosition: GroupPositionValue | null
): "SAME" | "DIFFERENT" | null {
  if (position === null || groupPosition === null) return null;
  if (position !== "POUR" && position !== "CONTRE" && position !== "ABSTENTION") return null;
  return position === groupPosition ? "SAME" : "DIFFERENT";
}

const OFFICIAL_PREFIX =
  /^(?:l'|l’)?(?:ensemble|la première partie|la seconde partie|la deuxième partie)\s+(?:du|de la|des|de l'|de l’)\s*/i;
const READING_SUFFIX = /\s*\((?:[^()]*lecture[^()]*|texte de la commission[^()]*)\)\.?\s*$/i;

export interface KeyTextTitleInput {
  /** Short title of the legislative dossier, when the scrutin is attached to one. */
  dossierShortTitle: string | null;
  /** Official title: "l'ensemble du projet de loi ... (première lecture)." */
  title: string;
}

/**
 * Short, readable name of the text. Dossier titles are stored as the official object of the text
 * ("Visant au renforcement de...", "La protection des enfants"): they only get a capital letter.
 */
export function keyTextTitle({ dossierShortTitle, title }: KeyTextTitleInput): string {
  const chosen =
    dossierShortTitle?.trim() ||
    title.replace(OFFICIAL_PREFIX, "").replace(READING_SUFFIX, "").trim() ||
    title;
  return chosen.charAt(0).toUpperCase() + chosen.slice(1);
}

/**
 * Postgres patterns (`~*`) for a vote on a whole text, read in SQL before the dossier dedup and
 * the row limit. `ScrutinType.FINAL` also covers votes on one part of a budget bill, which must
 * never be shown as a vote on the text: same reading as `classifyVoteScope` ("WHOLE", not "PART").
 */
export const WHOLE_TEXT_TITLE_PATTERN =
  "l['’]ensemble\\s+(du|de la|des|la)\\s+(projet|proposition)";
export const PART_TITLE_PATTERN =
  "(première|deuxième|seconde|troisième|quatrième|cinquième)\\s+partie\\s+d(u|e\\s+la)\\s+(projet|proposition)";
