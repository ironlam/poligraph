/**
 * Open-data portals where a collectivity publishes the acts of its council (Territoires v2, D27).
 * One sheet per collectivity: where the dataset is, which fields carry the date and the subject,
 * and how a row says it was voted in plenary session. No code: the engine is the same for all
 * (`src/lib/territoires/seances-portail.ts`), and a sheet can only point at a portal of the
 * source register (`veille-sources.ts`).
 *
 * To add a collectivity: one sheet here, its portal in the register, and a real extract of the
 * dataset in the tests.
 */
export interface FichePortail {
  /** `REG:<code>` or `DEP:<code>`. */
  territoire: `${"REG" | "DEP"}:${string}`;
  /** Host of the portal, Opendatasoft "explore" API v2.1. */
  portail: string;
  /** Identifier of the dataset on that portal. */
  jeu: string;
  champs: { date: string; objet: string };
  /** A row belongs to a plenary session when this field holds this value. */
  seance: { champ: string; valeur: string };
  /**
   * Rows a day needs to count as a session, for a portal whose field also tags stray acts.
   * One by default.
   */
  seuil?: number;
  /** Shown as the source of the event. */
  sourceLabel: string;
}

export const VEILLE_PORTAILS: readonly FichePortail[] = [
  {
    territoire: "REG:11",
    portail: "data.iledefrance.fr",
    jeu: "rapports-et-deliberations-du-conseil-regional-ile-de-france-et-de-sa-commission-",
    champs: { date: "date_decision", objet: "titre" },
    seance: { champ: "type_seance", valeur: "Conseil régional" },
    sourceLabel: "Région Île-de-France, données ouvertes",
  },
  {
    territoire: "REG:24",
    portail: "data.centrevaldeloire.fr",
    jeu: "deliberations-2021-2028-du-conseil-regional-centre-val-de-loire",
    champs: { date: "delib_date", objet: "delib_objet" },
    seance: { champ: "type_session", valeur: "Assemblée plénière" },
    sourceLabel: "Région Centre-Val de Loire, données ouvertes",
  },
  {
    territoire: "REG:53",
    portail: "data.bretagne.bzh",
    jeu: "delib-sa",
    champs: { date: "delib_date", objet: "delib_objet" },
    seance: { champ: "organe_competent", valeur: "Conseil régional" },
    // The field also tags orders signed between sessions (two on 2026-10-08): a session day
    // carries many deliberations, a stray act one or two.
    seuil: 5,
    sourceLabel: "Région Bretagne, données ouvertes",
  },
];
