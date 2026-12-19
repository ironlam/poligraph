import type { DataSource, MandateType, PoliticalPosition, SourceType } from "@/types";

export const NATIONAL_MANDATE_TYPES: MandateType[] = [
  "DEPUTE",
  "SENATEUR",
  "DEPUTE_EUROPEEN",
  "MINISTRE",
  "SECRETAIRE_ETAT",
  "PREMIER_MINISTRE",
  "PRESIDENT_REPUBLIQUE",
];

export const LOCAL_MANDATE_TYPES: MandateType[] = [
  "MAIRE",
  "MAIRE_ARRONDISSEMENT",
  "ADJOINT_MAIRE",
  "CONSEILLER_MUNICIPAL",
  "PRESIDENT_DEPARTEMENT",
  "VICE_PRESIDENT_DEPARTEMENT",
  "CONSEILLER_DEPARTEMENTAL",
  "PRESIDENT_REGION",
  "VICE_PRESIDENT_REGION",
  "CONSEILLER_REGIONAL",
];

export const MANDATE_TYPE_LABELS: Record<MandateType, string> = {
  DEPUTE: "Député",
  SENATEUR: "Sénateur",
  DEPUTE_EUROPEEN: "Député européen",
  PRESIDENT_REPUBLIQUE: "Président de la République",
  PREMIER_MINISTRE: "Premier ministre",
  MINISTRE: "Ministre",
  SECRETAIRE_ETAT: "Secrétaire d'État",
  MINISTRE_DELEGUE: "Ministre délégué",
  PRESIDENT_REGION: "Président de région",
  VICE_PRESIDENT_REGION: "Vice-président du conseil régional",
  PRESIDENT_DEPARTEMENT: "Président de département",
  VICE_PRESIDENT_DEPARTEMENT: "Vice-président du conseil départemental",
  MAIRE: "Maire",
  MAIRE_ARRONDISSEMENT: "Maire d'arrondissement",
  ADJOINT_MAIRE: "Adjoint au maire",
  CONSEILLER_REGIONAL: "Conseiller régional",
  CONSEILLER_DEPARTEMENTAL: "Conseiller départemental",
  CONSEILLER_MUNICIPAL: "Conseiller municipal",
  PRESIDENT_PARTI: "Dirigeant(e) de parti",
  PRESIDENT_INTERCOMMUNALITE: "Président d'intercommunalité",
  OTHER: "Autre mandat",
};

// Feminize institutional roles based on civility
export function feminizeRole(role: string, civility?: string | null): string {
  if (civility !== "Mme") return role;
  return role.replace(/^Président /, "Présidente ").replace(/^Vice-président /, "Vice-présidente ");
}

// Source type labels (for affair sources)
export const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  WIKIDATA: "Wikidata",
  JUDILIBRE: "Judilibre",
  LEGIFRANCE: "Légifrance",
  PRESSE: "Presse",
  WIKIPEDIA: "Wikipedia",
  MANUAL: "Saisie manuelle",
};

// Data source labels
export const DATA_SOURCE_LABELS: Record<DataSource, string> = {
  ASSEMBLEE_NATIONALE: "Assemblée nationale",
  SENAT: "Sénat",
  PARLEMENT_EUROPEEN: "Parlement européen",
  WIKIDATA: "Wikidata",
  HATVP: "HATVP",
  GOUVERNEMENT: "Gouvernement",
  NOSDEPUTES: "NosDéputés.fr",
  WIKIPEDIA: "Wikipédia",
  MANUAL: "Saisie manuelle",
  RNE: "Répertoire National des Élus",
  MUNICIPALES: "Candidatures municipales",
  PRESS: "Presse",
  FACTCHECK: "Fact-checks",
  JUDILIBRE: "Judilibre",
  OPENSANCTIONS: "OpenSanctions",
  CONSEIL_CONSTITUTIONNEL: "Conseil constitutionnel",
};

export const DATA_SOURCE_URLS: Record<DataSource, string> = {
  ASSEMBLEE_NATIONALE: "https://www.assemblee-nationale.fr/dyn/deputes/",
  SENAT: "https://www.senat.fr/senateur/",
  PARLEMENT_EUROPEEN: "https://www.europarl.europa.eu/meps/fr/",
  WIKIDATA: "https://www.wikidata.org/wiki/",
  HATVP: "https://www.hatvp.fr/",
  GOUVERNEMENT: "https://www.gouvernement.fr/",
  NOSDEPUTES: "https://www.nosdeputes.fr/",
  WIKIPEDIA: "https://fr.wikipedia.org/wiki/",
  MANUAL: "",
  RNE: "https://www.data.gouv.fr/fr/datasets/repertoire-national-des-elus-1/",
  MUNICIPALES:
    "https://www.data.gouv.fr/datasets/elections-municipales-2026-listes-candidates-au-premier-tour",
  PRESS: "",
  FACTCHECK: "",
  JUDILIBRE: "https://www.courdecassation.fr/acces-rapide-judilibre",
  OPENSANCTIONS: "https://www.opensanctions.org/entities/",
  CONSEIL_CONSTITUTIONNEL: "https://www.conseil-constitutionnel.fr/",
};

// Political position labels (for parties)
export const POLITICAL_POSITION_LABELS: Record<PoliticalPosition, string> = {
  FAR_LEFT: "Extrême gauche",
  LEFT: "Gauche",
  CENTER_LEFT: "Centre gauche",
  CENTER: "Centre",
  CENTER_RIGHT: "Centre droit",
  RIGHT: "Droite",
  FAR_RIGHT: "Extrême droite",
};

export const POLITICAL_POSITION_COLORS: Record<PoliticalPosition, string> = {
  FAR_LEFT: "bg-red-200 text-red-900 dark:bg-red-900/50 dark:text-red-200",
  LEFT: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  CENTER_LEFT: "bg-pink-100 text-pink-800 dark:bg-pink-900/40 dark:text-pink-300",
  CENTER: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300",
  CENTER_RIGHT: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300",
  RIGHT: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
  FAR_RIGHT: "bg-blue-200 text-blue-900 dark:bg-blue-900/50 dark:text-blue-200",
};

// Order for display (left to right)
export const POLITICAL_POSITION_ORDER: PoliticalPosition[] = [
  "FAR_LEFT",
  "LEFT",
  "CENTER_LEFT",
  "CENTER",
  "CENTER_RIGHT",
  "RIGHT",
  "FAR_RIGHT",
];
