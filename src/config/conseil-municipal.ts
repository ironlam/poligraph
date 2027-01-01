/**
 * Pages « conseil municipal » (/territoires/communes/<segment>/conseil) and the citizen reports
 * that fill them. A trial decided on 2027-01-01: the communes of 10 000 inhabitants and more,
 * about 1 000 pages, measured over four weeks (clicks on the "conseil municipal de X" queries,
 * reports per 1 000 visits, review minutes per report).
 *
 * A citizen never writes what is published: they point to an official document (agenda, minutes,
 * list of deliberations, video of a session), which arrives as a draft a person reviews. Closed
 * fields only, no free text, nothing about the contributor kept or shown.
 */

/**
 * Population floor of the trial. Below it the page does not exist (404) and the form refuses
 * the commune. Measured on 2027-01-01: about 1 000 communes at or above it.
 */
export const CONSEIL_PAGE_MIN_POPULATION = 10_000;

/** Kinds of document a report may point to, in the order of a session's life. */
export const CONSEIL_DOCUMENTS = [
  "ORDRE_DU_JOUR",
  "LISTE_DELIBERATIONS",
  "PROCES_VERBAL",
  "VIDEO",
] as const;
export type ConseilDocument = (typeof CONSEIL_DOCUMENTS)[number];

export const CONSEIL_DOCUMENT_LABELS: Record<ConseilDocument, string> = {
  ORDRE_DU_JOUR: "Ordre du jour",
  LISTE_DELIBERATIONS: "Liste des délibérations",
  PROCES_VERBAL: "Procès-verbal",
  VIDEO: "Vidéo de la séance",
};

/** Help line under each field of the form. */
export const CONSEIL_DOCUMENT_AIDES: Record<ConseilDocument, string> = {
  ORDRE_DU_JOUR: "La convocation ou l'ordre du jour publié avant la séance.",
  LISTE_DELIBERATIONS: "La liste des délibérations examinées, publiée dans la semaine.",
  PROCES_VERBAL: "Le procès-verbal, publié après avoir été arrêté à la séance suivante.",
  VIDEO:
    "L'enregistrement ou la retransmission de la séance, sur le site ou la chaîne de la mairie.",
};

/** Every citizen report carries this at the head of its `dedupeKey`. */
export const CONSEIL_SIGNALEMENT_CLE = "citoyen:conseil:";

/**
 * Reports accepted per hour, all addresses together. The per-address limit (the `feedback` tier
 * of the proxy, shared with the general form) does not hold back a robot spread over many
 * addresses: this bounds what the review queue can receive. Same reasoning as
 * FEEDBACK_GLOBAL_CAP.
 */
export const CONSEIL_SIGNALEMENT_CAP_HEURE = 30;
export const CONSEIL_SIGNALEMENT_FENETRE_MS = 60 * 60 * 1000;

/** Drafts one commune may hold at once: past it, the next report waits for a review. */
export const CONSEIL_BROUILLONS_PAR_COMMUNE = 20;

/**
 * A form sent faster than this after it was shown is a robot. Not a security boundary (the value
 * comes from the client), one more filter next to the trap field and the caps.
 */
export const CONSEIL_FORMULAIRE_DELAI_MIN_MS = 3_000;

/** Earliest session a report may date: older minutes belong to archives, not to this page. */
export const CONSEIL_SEANCE_DATE_MIN = "2020-01-01";
/**
 * An agenda is published before its session (the convocation is sent days ahead): it may date a
 * session up to this many days ahead. Every other document dates a session already held.
 */
export const CONSEIL_ORDRE_DU_JOUR_AVANCE_JOURS = 31;

/** Sessions shown on the page, the most recent first. */
export const CONSEIL_SEANCES_LIMITE = 24;
/**
 * Published documents read to fill them. Measured on 2027-01-01: none yet. At four documents per
 * session, 24 sessions is two years of monthly councils; past the bound the oldest ones leave the
 * page and the page says so.
 */
export const CONSEIL_DOCUMENTS_LECTURE = CONSEIL_SEANCES_LIMITE * CONSEIL_DOCUMENTS.length;

/** Drafts shown at once in the admin queue. */
export const CONSEIL_FILE_ADMIN = 50;

/** Why a report was turned down. A closed list, so the trial can count them. */
export const CONSEIL_MOTIFS_REJET = {
  PAS_OFFICIEL: "Le lien ne mène pas à un document officiel de la commune",
  MAUVAIS_DOCUMENT: "Le document n'est pas du type indiqué",
  DATE_ERRONEE: "La date ne correspond pas à la séance",
  DOUBLON: "Document déjà publié",
  LIEN_MORT: "Lien inaccessible",
  AUTRE: "Autre",
} as const;
export type ConseilMotifRejet = keyof typeof CONSEIL_MOTIFS_REJET;

const LEGIFRANCE = "https://www.legifrance.gouv.fr/codes/article_lc";

/**
 * What the law requires a commune to publish, read on Légifrance on 2027-01-01 (versions in force
 * since 2022-07-01, ordonnance n° 2021-1310). Common regime only: see `appliqueRegimeCommun`.
 */
export const CONSEIL_OBLIGATIONS = [
  {
    texte:
      "Dans un délai d'une semaine, la liste des délibérations examinées par le conseil municipal est affichée à la mairie et mise en ligne sur le site internet de la commune, lorsqu'il existe.",
    label: "Code général des collectivités territoriales, article L. 2121-25",
    url: `${LEGIFRANCE}/LEGIARTI000044190507`,
  },
  {
    texte:
      "Le procès-verbal de chaque séance est arrêté au début de la séance suivante. Dans la semaine qui suit, il est publié de manière permanente et gratuite sur le site internet de la commune, lorsqu'il existe, et un exemplaire papier est mis à la disposition du public.",
    label: "Code général des collectivités territoriales, article L. 2121-15",
    url: `${LEGIFRANCE}/LEGIARTI000044190488`,
  },
] as const;

export const CONSEIL_OBLIGATIONS_VERIFIE_LE = "2027-01-01";

/**
 * Moselle, Bas-Rhin, Haut-Rhin (local law, CGCT art. L. 2541-1 and following), Saint-Pierre-et-
 * Miquelon, Polynésie française and Nouvelle-Calédonie: whether L. 2121-15 and L. 2121-25 apply
 * there as written was not verified, so the page states no obligation for their communes.
 */
const HORS_REGIME_COMMUN: ReadonlySet<string> = new Set(["57", "67", "68", "975", "987", "988"]);

export function appliqueRegimeCommun(departmentCode: string): boolean {
  return !HORS_REGIME_COMMUN.has(departmentCode);
}
