import type { CandidacyStatus, ThemeCategory } from "@/generated/prisma";
import { THEME_CATEGORY_LABELS } from "@/config/labels";
import { truncateAtWord } from "@/lib/presidentielle/measure-seo";
import { formatDate } from "@/lib/utils";

/** Below this many published measures, title and description stay generic rather than quote a count. */
const COUNTED_MEASURES_MIN = 10;

/** « de Gilles Platret », « d'Éric Zemmour ». */
function dePerson(name: string): string {
  return /^[AEIOUYÉÈÊÂÎÔH]/i.test(name) ? `d'${name}` : `de ${name}`;
}

/** Status wording for a fiche with no programme to show. Nouns, so no grammatical gender to guess. */
const STATUS_TITLE_LABELS: Record<CandidacyStatus, string> = {
  OFFICIAL: "candidature officielle à la présidentielle 2027",
  DECLARE: "candidature annoncée à la présidentielle 2027",
  PRESSENTI: "candidature pressentie à la présidentielle 2027",
  ENVISAGE: "candidature évoquée pour la présidentielle 2027",
  RETIRE: "candidature retirée à la présidentielle 2027",
};

/**
 * The title answers what the fiche holds. A withdrawn candidacy says so first, whatever its
 * programme: a count alone would read as a running campaign. The root layout appends " | Poligraph".
 */
export function candidateTitle(
  name: string,
  fiche: { status: CandidacyStatus; hasProgramme: boolean; measureCount: number }
): string {
  if (fiche.status === "RETIRE" || !fiche.hasProgramme) {
    return `${name} : ${STATUS_TITLE_LABELS[fiche.status]}`;
  }
  if (fiche.measureCount >= COUNTED_MEASURES_MIN) {
    // "of the programme", not "the programme in N measures": the count is what we documented.
    return `${name} : ${fiche.measureCount.toLocaleString("fr-FR")} mesures de son programme 2027`;
  }
  return `${name} : programme pour la présidentielle 2027`;
}

/**
 * Describe only what the fiche shows. Without any published measure, the candidacy itself (status,
 * party, announcement date) and the state of OUR work on the programme, in the fiche's own words.
 */
export function candidateDescription(
  name: string,
  stats: {
    measureCount: number;
    themesCoveredCount: number;
    topThemes: ThemeCategory[];
    status: CandidacyStatus;
    partyLabel: string | null;
    declaredAt: Date | null;
    programmeIdentified: boolean;
    /** Current mandate or office as the profile names it ("Maire de Cannes"), if any. */
    currentRole?: string | null;
  }
): string {
  if (stats.measureCount === 0) {
    // Who the person is comes first: a search on a name asks that before any programme.
    const role = stats.currentRole?.trim()
      ? `${stats.currentRole.trim().charAt(0).toUpperCase()}${stats.currentRole.trim().slice(1)}. `
      : "";
    const who = `${dePerson(name)}${stats.partyLabel ? ` (${stats.partyLabel})` : ""}`;
    const opening = {
      OFFICIAL: `Candidature officielle ${who} à la présidentielle 2027.`,
      DECLARE: stats.declaredAt
        ? `Candidature ${who} à la présidentielle 2027, annoncée le ${formatDate(stats.declaredAt)}.`
        : `Candidature annoncée ${who} à la présidentielle 2027.`,
      PRESSENTI: `Candidature pressentie ${who} à la présidentielle 2027.`,
      ENVISAGE: `Candidature évoquée ${who} pour la présidentielle 2027.`,
      RETIRE: `Candidature retirée ${who} à la présidentielle 2027.`,
    }[stats.status];
    // A withdrawn candidacy has no programme left to wait for.
    if (stats.status === "RETIRE") return truncateAtWord(`${role}${opening}`, 155);
    // What the fiche offers, not what it lacks: the source of the status is always there.
    const programme = stats.programmeIdentified
      ? "Programme repéré, en cours de traitement."
      : "Source de l'annonce et suivi du programme sur sa fiche.";
    return truncateAtWord(`${role}${opening} ${programme}`, 155);
  }
  if (stats.measureCount < COUNTED_MEASURES_MIN) {
    return truncateAtWord(
      `Les mesures documentées ${dePerson(name)} pour la présidentielle 2027, par thème, avec leurs sources.`,
      155
    );
  }
  const base = `${stats.measureCount.toLocaleString("fr-FR")} mesures documentées ${dePerson(name)} pour 2027 sur ${stats.themesCoveredCount} ${stats.themesCoveredCount === 1 ? "thème" : "thèmes"}, avec leurs sources.`;
  const invitation = " Comparez avec les autres candidats.";
  const themes = stats.topThemes.slice(0, 3).map((t) => THEME_CATEGORY_LABELS[t]);
  // Whole labels only: never cut a theme into a misleading fragment to fit a snippet.
  while (themes.length && `${base} ${themes.join(", ")}.${invitation}`.length > 155) themes.pop();
  if (themes.length) return `${base} ${themes.join(", ")}.${invitation}`;
  if (`${base}${invitation}`.length <= 155) return `${base}${invitation}`;
  return truncateAtWord(base, 155);
}
