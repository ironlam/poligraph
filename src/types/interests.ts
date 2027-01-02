/**
 * What the « Intérêts déclarés » block of a profile shows, stored in the profile document.
 * Declared interests themselves come from the HATVP declarations the document already holds.
 */

export interface ProfileDeport {
  chamber: "AN" | "SENAT";
  /** ISO date (yyyy-mm-dd) of the declaration. */
  declaredOn: string;
  target: string;
  scope: string | null;
  reading: string | null;
  instance: string | null;
  sourceUrl: string;
}

export interface ProfileCitedOrganization {
  name: string;
  /** Amendments of this person whose exposé names the organisation. */
  amendmentsCount: number;
  /** Dossiers of those amendments, most recent first, bounded. */
  dossiers: { slug: string; title: string }[];
  /** A few of the amendments themselves, linked to their official page (exposé sommaire). */
  amendments: { number: string; url: string }[];
}

export interface ProfileInterests {
  deports: ProfileDeport[];
  citedOrganizations: ProfileCitedOrganization[];
  /** Organisations cited beyond the ones listed (the list is bounded). */
  citedOrganizationsMore: number;
}

/** One organisation that declared an action on a dossier, for the dossier page. */
export interface DossierDeclaredOrganization {
  name: string;
  category: string | null;
  /** Declared activities of the organisation linked to this dossier. */
  activitiesCount: number;
  hatvpUrl: string;
}

export interface DossierDeclaredInterests {
  organizations: DossierDeclaredOrganization[];
  /** Organisations beyond the listed ceiling. */
  more: number;
}

/** Result of a decision on the dictionary of cited organisations (admin). */
export type OrganizationReviewOutcome =
  | { ok: true; profilesToRefresh: number }
  | { ok: false; message: string };
