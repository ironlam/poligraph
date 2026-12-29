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

export type FicheImportReport = {
  /** Corrections applied to the text before validation (Paris, Lyon, Marseille codes). */
  notices: string[];
  /** Block the import. */
  errors: string[];
  /** Do not block the import, but each one will block a publication or deserves a look. */
  warnings: string[];
  target: FicheImportTarget | null;
  counts: { mandates: number; affairs: number; sources: number; events: number };
};

export type FicheImportCreated = {
  politician: { id: string; fullName: string; created: boolean };
  mandates: number;
  affairs: Array<{ id: string; title: string; events: number }>;
  warnings: string[];
};

export type FicheImportActionResult =
  | { kind: "report"; report: FicheImportReport }
  | { kind: "imported"; report: FicheImportReport; created: FicheImportCreated };
