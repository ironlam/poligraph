/**
 * Noms usuels sous lesquels on cherche un parti, en plus de son nom et de son sigle (`Party.name`,
 * `Party.shortName`, déjà cherchés). Clé : slug du parti. Valeurs : formes tapées par les lecteurs,
 * anciens noms d'un parti renommé, pluriels. Comparées après normalisation (minuscules, sans
 * accents ni ponctuation) et seulement en entier : « fi » ne trouve pas « fibre ».
 *
 * Liste éditoriale : un ajout se vérifie (renommage officiel, usage courant), sans surnom
 * péjoratif ni étiquette de coalition attribuée à un seul parti.
 */
export const PARTY_SEARCH_ALIASES: Readonly<Record<string, readonly string[]>> = {
  "rassemblement-national": ["front national", "fn"],
  renaissance: ["en marche", "la republique en marche", "lrem", "larem", "rem"],
  "la-france-insoumise": ["insoumis", "insoumise", "insoumises", "france insoumise", "fi"],
  "les-republicains": ["republicains", "republicain", "ump"],
  "les-ecologistes-europe-ecologie-les-verts": [
    "ecologistes",
    "ecologiste",
    "les verts",
    "verts",
    "europe ecologie",
    "ecolo",
    "ecolos",
  ],
  "parti-socialiste": ["socialistes", "socialiste"],
  "parti-communiste-francais": ["pc", "parti communiste", "communistes", "communiste"],
  "mouvement-democrate": ["modem"],
  reconquete: ["reconquete"],
};
