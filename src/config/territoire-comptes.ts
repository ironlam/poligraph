import type { RepereTerritoryKind } from "@/config/territoire-reperes";
import { repereMethode } from "@/config/territoire-methodes";
import { TERRITOIRES_SOURCES } from "@/config/territoires-sources";

/**
 * Indicators of "Les comptes de la collectivité" (Territoires v2, lot C, D28). Rows live in
 * `TerritoireRepere`, but the family is shown outside "Le territoire en chiffres", so its keys are
 * not in REPERE_INDICATORS. Free of server imports: the importer, the readers and the tests read
 * the same definitions.
 *
 * Each aggregate is stored twice, as two indicators: the OFGL amount per inhabitant (shown first)
 * and the total amount. The per-inhabitant figure is the producer's, never recomputed here.
 */

export type CompteAgregatKey =
  | "depenses_fonctionnement"
  | "frais_personnel"
  | "depenses_equipement"
  | "encours_dette"
  | "epargne_brute";

export interface CompteAgregat {
  key: CompteAgregatKey;
  /** Value of the `agregat` field in the OFGL datasets, exact spelling (no accent on Epargne). */
  ofglAgregat: string;
  /** Method page; its title is the label shown to readers. */
  methodSlug: string;
}

/** The five aggregates of the summary, in display order. */
export const COMPTES_AGREGATS: readonly CompteAgregat[] = [
  {
    key: "depenses_fonctionnement",
    ofglAgregat: "Dépenses de fonctionnement",
    methodSlug: "depenses-de-fonctionnement",
  },
  { key: "frais_personnel", ofglAgregat: "Frais de personnel", methodSlug: "frais-de-personnel" },
  {
    key: "depenses_equipement",
    ofglAgregat: "Dépenses d'équipement",
    methodSlug: "depenses-d-equipement",
  },
  { key: "encours_dette", ofglAgregat: "Encours de dette", methodSlug: "encours-de-dette" },
  { key: "epargne_brute", ofglAgregat: "Epargne brute", methodSlug: "epargne-brute" },
];

export type CompteMesure = "PAR_HABITANT" | "MONTANT";

export const COMPTES_UNITS: Record<CompteMesure, string> = {
  PAR_HABITANT: "€/hab",
  MONTANT: "€",
};

export const COMPTES_INDICATOR_PREFIX = "comptes_";

const MESURE_SUFFIX: Record<CompteMesure, string> = {
  PAR_HABITANT: "par_habitant",
  MONTANT: "montant",
};

export function compteIndicatorKey(agregat: CompteAgregatKey, mesure: CompteMesure): string {
  return `${COMPTES_INDICATOR_PREFIX}${agregat}_${MESURE_SUFFIX[mesure]}`;
}

/** Inverse of compteIndicatorKey; undefined for any key outside the family. */
export function parseCompteIndicatorKey(
  key: string
): { agregat: CompteAgregat; mesure: CompteMesure } | undefined {
  for (const agregat of COMPTES_AGREGATS) {
    for (const mesure of Object.keys(MESURE_SUFFIX) as CompteMesure[]) {
      if (compteIndicatorKey(agregat.key, mesure) === key) return { agregat, mesure };
    }
  }
  return undefined;
}

export function compteLabel(agregat: CompteAgregat): string {
  const m = repereMethode(agregat.methodSlug);
  if (!m) throw new Error(`Page de méthode absente : ${agregat.methodSlug}`);
  return m.title;
}

/** Communes only: which entity of each year is the commune of today (SIREN), and whether its
 * account exists. Read with the accounts of the same exercise. */
export const COMPTES_DISPONIBILITE_DATASET = "disponibilite-des-comptes-des-communes";

/**
 * Scales of the accounts: the three of the reperes, plus the intercommunalities (lot D), keyed by
 * their SIREN. EPCI stays out of RepereTerritoryKind: no other repere exists at that scale.
 */
export type ComptesScale = RepereTerritoryKind | "EPCI";

/** One OFGL consolidated dataset per scale, and its entry in the licence registry. */
export const COMPTES_DATASETS: Record<ComptesScale, { datasetId: string; sourceId: string }> = {
  COM: { datasetId: "ofgl-base-communes-consolidee", sourceId: "ofgl-comptes-communes" },
  DEP: { datasetId: "ofgl-base-departements-consolidee", sourceId: "ofgl-comptes-departements" },
  REG: { datasetId: "ofgl-base-regions-consolidee", sourceId: "ofgl-comptes-regions" },
  // EPCI à fiscalité propre, établissements publics territoriaux and Métropole de Lyon (read on
  // 2026-11-29: categories GFP, EPT and ML).
  EPCI: { datasetId: "ofgl-base-gfp-consolidee", sourceId: "ofgl-comptes-gfp" },
};

/** First exercise of the series: the communes dataset starts in 2018 (read 2026-11-21). */
export const COMPTES_PREMIER_EXERCICE = 2018;

/**
 * Last exercise shown, the same at every scale. OFGL publishes an exercise in July with the
 * first balances, then completes it "fin décembre" with the DGFiP's final ones. The 2025 update
 * landed on 2026-12-14 (groupements) and 2026-12-16 (communes), read in the
 * `historique-maj-jeux-donnees` dataset on 2026-12-26; departments and regions carry 2025 since
 * 2026-07-17. Raise to 2026 only after the December 2027 update.
 */
export const COMPTES_DERNIER_EXERCICE = 2025;

/**
 * The `RepereSource` row of one scale, built from the licence registry. A source without an
 * established licence blocks the import. `methodSlug` is null: one dataset feeds five method
 * pages, and each indicator names its own.
 */
export function compteRepereSource(scale: ComptesScale) {
  const { sourceId } = COMPTES_DATASETS[scale];
  const s = TERRITOIRES_SOURCES.find((x) => x.id === sourceId);
  if (!s) throw new Error(`Source absente du registre : ${sourceId}`);
  if (!s.licence.name || !s.licence.url || !s.attribution) {
    throw new Error(`Licence ou attribution non établie pour ${sourceId} : import bloqué`);
  }
  return {
    producer: s.producer,
    resourceUrl: s.url,
    licenceName: s.licence.name,
    licenceUrl: s.licence.url,
    attribution: s.attribution,
    methodSlug: null,
  };
}

/**
 * Departments whose accounts are not filed under their own code, keyed by the SIREN of the
 * accounting entity (read in the OFGL departments dataset on 2026-11-22). From 2018 to 2020 the
 * Bas-Rhin and the Haut-Rhin are both coded "67A"; from 2021 the Collectivité européenne d'Alsace
 * holds the accounts of both. The Métropole de Lyon ("691", SIREN 200046977) is no Poligraph
 * department: its rows are reported, not written.
 */
export const COMPTES_DEP_BY_SIREN: Readonly<Record<string, readonly string[]>> = {
  "226700011": ["67"],
  "226800019": ["68"],
  "200094332": ["67", "68"],
};

/** Name shown when the accounts are those of a collectivity other than the territory itself. */
export const COMPTES_SCOPE_LABELS: Readonly<Record<string, string>> = {
  "200094332": "Collectivité européenne d'Alsace",
  "217500016": "Ville de Paris",
  // Single collectivities filed in the regions dataset (read on 2026-11-22).
  "200076958": "Collectivité de Corse",
  "200055507": "Collectivité territoriale de Martinique",
  "200052678": "Collectivité territoriale de Guyane",
};

/** Why a territory has no accounts row; never shown as a zero. */
export type CompteAbsenceReason =
  | "COMPTE_NON_PUBLIE"
  | "COMMUNE_FORMEE_APRES"
  | "INTERCOMMUNALITE_FORMEE_APRES"
  | "COMMUNE_INCONNUE_OFGL"
  | "COLLECTIVITE_UNIQUE"
  | "COMPTES_AU_DEPARTEMENT"
  | "ARRONDISSEMENT_SANS_COMPTE"
  | "HORS_PERIMETRE_OFGL"
  | "POPULATION_NULLE"
  | "VALEUR_NEGATIVE_SOURCE";

/** Territories with no accounts of their own at a scale, and why (read on 2026-11-22). */
export const COMPTES_ABSENCES: Readonly<
  Record<ComptesScale, Readonly<Record<string, CompteAbsenceReason>>>
> = {
  COM: {},
  EPCI: {},
  // Corse, Martinique and Guyane: one collectivity, filed in the regions dataset.
  DEP: {
    "2A": "COLLECTIVITE_UNIQUE",
    "2B": "COLLECTIVITE_UNIQUE",
    "972": "COLLECTIVITE_UNIQUE",
    "973": "COLLECTIVITE_UNIQUE",
  },
  // Mayotte: a department that also holds the powers of a region, filed in the departments dataset.
  REG: { "06": "COMPTES_AU_DEPARTEMENT" },
};

/** Arrondissements of Paris, Lyon and Marseille: their spending sits in the city's accounts. */
export const ARRONDISSEMENT_PLM = /^(751(0[1-9]|1[0-9]|20)|6938[1-9]|132(0[1-9]|1[0-6]))$/;

/** Overseas collectivities outside the OFGL datasets: Saint-Pierre-et-Miquelon, Saint-Barthélemy, Saint-Martin and the Pacific (975, 977, 978, 98x). */
export const HORS_PERIMETRE_OFGL = /^(97[578]|98)/;

/** Said in place of a figure that is not established, one sentence per reason. */
export const COMPTES_ABSENCE_WORDS: Record<CompteAbsenceReason, string> = {
  COMPTE_NON_PUBLIE: "L'OFGL ne publie pas de compte de cette collectivité pour cet exercice.",
  COMMUNE_FORMEE_APRES:
    "La commune a été formée après cet exercice : les comptes des communes qui l'ont précédée ne sont pas les siens.",
  INTERCOMMUNALITE_FORMEE_APRES:
    "L'intercommunalité a été formée après cet exercice : les comptes des groupements qui l'ont précédée ne sont pas les siens.",
  COMMUNE_INCONNUE_OFGL: "L'OFGL ne publie pas de compte sous le code de cette commune.",
  COLLECTIVITE_UNIQUE:
    "Ce département n'a pas de conseil départemental : une collectivité unique en exerce les compétences, et ses comptes figurent sur la page de la région.",
  COMPTES_AU_DEPARTEMENT:
    "Le département de Mayotte exerce aussi les compétences de la région : ses comptes figurent sur la page du département.",
  ARRONDISSEMENT_SANS_COMPTE:
    "Un arrondissement n'a pas de compte propre : ses dépenses figurent dans les comptes de la ville.",
  HORS_PERIMETRE_OFGL:
    "Les comptes des collectivités de ce territoire ne figurent pas dans les données de l'OFGL.",
  POPULATION_NULLE: "Pas de montant par habitant : la commune n'a pas d'habitant recensé.",
  VALEUR_NEGATIVE_SOURCE: "Montant négatif dans les données de l'OFGL, non affiché.",
};

/** Attribution the OFGL datasets carry (« calcul OFGL - source DGFiP »), for the source line. */
export const COMPTES_ATTRIBUTION_LIGNE = "Calcul OFGL, source DGFiP";
