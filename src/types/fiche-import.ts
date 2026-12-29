/** What the JSON import screen shows. Dates travel as ISO strings, the screen is a client. */

export type FicheImportHomonym = {
  id: string;
  publicId: string | null;
  slug: string;
  fullName: string;
  birthDate: string | null;
  birthPlace: string | null;
  publicationStatus: string;
  party: string | null;
  mandates: string[];
};

export type FicheImportTarget =
  | { kind: "new"; fullName: string; homonyms: FicheImportHomonym[] }
  | {
      kind: "existing";
      id: string;
      publicId: string | null;
      fullName: string;
      publicationStatus: string;
    };

export type FicheImportFieldChange = { field: string; before: string; after: string };

/**
 * One line of the differential. `manual`: a difference the import will not write, because the
 * row is published (RGPD art. 10: a published fiche changes through its edit form).
 */
export type FicheImportChange = {
  scope: "mandat" | "affaire" | "source" | "étape";
  label: string;
  action: "create" | "update" | "unchanged" | "manual";
  fields: FicheImportFieldChange[];
  note?: string;
  href?: string;
};

export type FicheImportReport = {
  /** Corrections applied to the text before validation (Paris, Lyon, Marseille codes). */
  notices: string[];
  /** Block the import. */
  errors: string[];
  /** Do not block the import, but each one will block a publication or deserves a look. */
  warnings: string[];
  target: FicheImportTarget | null;
  changes: FicheImportChange[];
  counts: { mandates: number; affairs: number; sources: number; events: number };
};

export type FicheImportCreated = {
  politician: { id: string; fullName: string; created: boolean };
  /** Written rows, by kind of write. */
  applied: { created: number; updated: number };
  affairs: Array<{ id: string; title: string; created: boolean }>;
  warnings: string[];
};

export type FicheImportActionResult =
  | { kind: "report"; report: FicheImportReport }
  | { kind: "imported"; report: FicheImportReport; created: FicheImportCreated };
