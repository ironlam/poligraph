/**
 * Elections whose results by commune come from « Données des élections agrégées » (data.gouv.fr,
 * Licence Ouverte 2.0), Territoires v2 lot D. Written by `sync:resultats-agreges`, read by the
 * commune dossier.
 */

export const SCRUTINS_AGREGES = [
  "legislatives-2024",
  "europeennes-2024",
  "regionales-2021",
  "departementales-2021",
] as const;

export type ScrutinAgregeSlug = (typeof SCRUTINS_AGREGES)[number];

export const ELECTIONS_AGREGEES_SOURCE = {
  label: "Données des élections agrégées, ministère de l'Intérieur (data.gouv.fr)",
  url: "https://www.data.gouv.fr/datasets/donnees-des-elections-agregees/",
} as const;

/** One record per election and round in SyncMetadata: its date is the reading date shown. */
export const resultatsAgregesSyncKey = (slug: string, tour: 1 | 2) =>
  `resultats-agreges:${slug}:t${tour}`;
