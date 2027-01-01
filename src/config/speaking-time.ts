/**
 * Speaking time of political personalities on television and radio, as recorded by the Arcom.
 *
 * Source: the Arcom's files on data.gouv.fr, under Licence Ouverte 2.0. The same figures are on
 * arcom.fr, whose legal notice asks for an express agreement before any electronic reproduction:
 * the importer reads data.gouv.fr only, and only the datasets the Arcom itself publishes there.
 */

/** The Arcom's organisation on data.gouv.fr. A dataset published by anyone else is never read. */
export const ARCOM_DATA_GOUV_ORGANIZATION_ID = "6246a8ef51bb06001c520e78";

/** Licence a dataset must carry to be imported (data.gouv.fr code of the Licence Ouverte 2.0). */
export const ARCOM_ACCEPTED_LICENSE = "lov2";

export const ARCOM_LICENSE_LABEL = "Licence Ouverte 2.0";

export type SpeakingTimeDatasetRule = {
  /** Matched against the dataset slug. */
  slug: RegExp;
  kind: "MONTHLY" | "CAMPAIGN";
  /** Election.slug of a campaign dataset. */
  electionSlug: string | null;
  /** Only the files whose title matches are read (the party files repeat the same minutes). */
  resourceTitle: RegExp;
};

/**
 * The datasets read, by slug, so that a new monthly or campaign dataset of the Arcom is picked up
 * without a code change. Measured on 2027-01-01: one monthly dataset (January to December 2025,
 * published with the 2026 municipales), no presidential 2027 dataset yet. The presidential 2022
 * files reached data.gouv.fr in October 2025 only, three years after the vote.
 */
export const SPEAKING_TIME_DATASET_RULES: readonly SpeakingTimeDatasetRule[] = [
  {
    slug: /^temps-de-parole-des-partis-et-personnalites-politiques/,
    kind: "MONTHLY",
    electionSlug: null,
    resourceTitle: /personnalit/i,
  },
  {
    slug: /^temps-de-parole-des-candidats-election-presidentielle-2027/,
    kind: "CAMPAIGN",
    electionSlug: "presidentielle-2027",
    resourceTitle: /./,
  },
];

/** Programme types of the monthly files, as coded by the Arcom. */
export const SPEAKING_TIME_PROGRAM_TYPE_LABELS: Record<string, string> = {
  JTF: "Journaux",
  MAG: "Magazines",
  PROG: "Autres programmes",
};

/**
 * Reviewed links, by normalised Arcom label (see `speakingTimePersonKey`): a politician slug to
 * link a label the name match leaves ambiguous, or null to keep a label off every profile when
 * the name match picked a homonym. Each entry says who checked it, when, and against what.
 */
export const SPEAKING_TIME_PERSON_OVERRIDES: Readonly<Record<string, string | null>> = {};

/** Months shown in the profile curve. */
export const SPEAKING_TIME_PROFILE_MONTHS = 12;

/** Antennas listed on the profile block, the rest folded. */
export const SPEAKING_TIME_PROFILE_TOP_SERVICES = 5;

/**
 * Rule of the presidential election, from the Arcom recommendation n° 2026-02 of 4 November 2026
 * (JORF). Its calendar was set before the vote was moved to 11 and 25 April 2027; the Arcom
 * announced an update that was not published on 2027-01-01. The pages show the dates of the
 * files, never these ones: these only explain the rule.
 */
export const PRESIDENTIAL_SPEAKING_TIME_RULE = {
  recommendation: {
    label: "Recommandation n° 2026-02 du 4 novembre 2026 de l'Arcom",
    url: "https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000055112592",
  },
  periods: [
    {
      id: "premiere-periode",
      label: "Première période",
      dates: "du 4 janvier au 15 mars 2027",
      rule: "Équité du temps de parole entre candidats déclarés ou présumés et leurs soutiens.",
      criteria: [
        "les résultats obtenus aux élections depuis la présidentielle de 2022 par le candidat ou les partis qui le soutiennent",
        "le nombre et les catégories d'élus des partis qui le soutiennent",
        "les sondages d'opinion publiés",
        "sa capacité à manifester l'intention d'être candidat : mandataire financier, réunions publiques, déplacements, exposition de sa personne et d'un programme, participation à des débats",
      ],
    },
    {
      id: "seconde-periode",
      label: "Seconde période",
      dates: "du 16 mars 2027, publication de la liste officielle, à la veille de la campagne",
      rule: "Équité du temps de parole et du temps d'antenne, dans des conditions de programmation comparables.",
      criteria: [
        "les mêmes éléments de représentativité",
        "la contribution du candidat à l'animation du débat électoral : réunions publiques, déplacements, exposition, participation à des débats",
      ],
    },
    {
      id: "campagne",
      label: "Campagne officielle",
      dates: "à partir du deuxième lundi avant le premier tour, puis entre les deux tours",
      rule: "Égalité du temps de parole et du temps d'antenne, dans des conditions de programmation comparables.",
      criteria: [],
    },
  ],
} as const;

export const SPEAKING_TIME_METHOD_PATH = "/methodologie/temps-de-parole";

/** Hub page of the presidential election, filled from the first Arcom file. */
export const PRESIDENTIAL_SPEAKING_TIME_PATH = "/elections/presidentielle-2027/temps-de-parole";
