import { MandateType } from "@/generated/prisma";
import { parisCalendarDay, sameCalendarDay } from "./rne-parse";
import type { HATVPCSV } from "./types";

/**
 * Who a HATVP declarant is on this site, as pure rules.
 *
 * The open data lists some seven thousand office holders and this site knows fifty thousand
 * people, a thousand of whom share their first and last name with someone else. A declaration
 * attached on a name alone can put a stranger's interests on a national figure's page, so a
 * declarant is linked only on a proof, tried in this order:
 *
 * 1. the HATVP identifier this site already holds for the person;
 * 2. the Assemblée or Sénat identifier the HATVP gives for a parliamentarian;
 * 3. the same name and the same birth date, read from the declarant's own published file;
 * 4. failing a birth date, a single namesake who holds a mandate of the declared level, in the
 *    declared department when both sides name one.
 *
 * Anything else is refused and counted, never guessed: two namesakes that both pass a rule are
 * a refusal too.
 *
 * A proof is then checked against the page it leads to: when the birth date the declarant
 * publishes is not the one this site holds, the page is reported, and what leaned on that date
 * is held back until someone has looked (see `contradictsBirthDate`, `partitionMixedPages`).
 */

/** The status the HATVP gives a declaration it has published, online or in the prefecture. */
export const HATVP_PUBLISHED_STATUS = "Livrée";

/**
 * A row is a declaration only once the HATVP has published it. The other statuses describe a
 * filing still under review, a waiver or a missing filing: nothing a reader could open.
 */
export function isPublishedDeclaration(row: Pick<HATVPCSV, "statut_publication">): boolean {
  return row.statut_publication === HATVP_PUBLISHED_STATUS;
}

/**
 * The status of a declaration filed and awaiting online publication. Its sibling "publication en
 * préfecture à venir" is a parliamentarian's asset declaration, never published online: it is
 * left out, as its published counterpart has no link either.
 */
export const HATVP_PENDING_STATUS = "Déclaration déposée - publication à venir";

/** A filing the HATVP has received and will publish: a deposit date, nothing to open yet. */
export function isPendingDeclaration(row: Pick<HATVPCSV, "statut_publication">): boolean {
  return row.statut_publication === HATVP_PENDING_STATUS;
}

/**
 * Mandates that corroborate a namesake, per HATVP `type_mandat`. `ctsp` (collectivities with a
 * special status) and `autre` have no counterpart here: those declarants are linked on an
 * identifier or a birth date only.
 */
export const HATVP_MANDATE_TYPES: Record<string, MandateType[]> = {
  depute: [MandateType.DEPUTE],
  senateur: [MandateType.SENATEUR],
  europe: [MandateType.DEPUTE_EUROPEEN],
  gouvernement: [
    MandateType.PREMIER_MINISTRE,
    MandateType.MINISTRE,
    MandateType.MINISTRE_DELEGUE,
    MandateType.SECRETAIRE_ETAT,
  ],
  president: [MandateType.PRESIDENT_REPUBLIQUE],
  commune: [MandateType.MAIRE, MandateType.MAIRE_ARRONDISSEMENT, MandateType.ADJOINT_MAIRE],
  epci: [MandateType.PRESIDENT_INTERCOMMUNALITE],
  region: [
    MandateType.PRESIDENT_REGION,
    MandateType.VICE_PRESIDENT_REGION,
    MandateType.CONSEILLER_REGIONAL,
  ],
  departement: [
    MandateType.PRESIDENT_DEPARTEMENT,
    MandateType.VICE_PRESIDENT_DEPARTEMENT,
    MandateType.CONSEILLER_DEPARTEMENTAL,
  ],
};

/**
 * The only mandates whose asset declaration the HATVP publishes online. A parliamentarian's or
 * an MEP's is open to consultation in the prefecture only (code électoral, art. LO 135-2 ; loi
 * n° 2013-907, art. 12), and the file the open data names for it answers 404. No link is stored
 * for those, so no surface can offer one.
 */
const ASSET_DECLARATION_ONLINE = new Set(["gouvernement", "president"]);
const ASSET_DOCUMENT = /^dsp/;

/** The document a reader can open for this row, or null when it is not published online. */
export function declarationDocumentUrl(
  row: Pick<HATVPCSV, "type_document" | "type_mandat" | "nom_fichier">
): string | null {
  if (!row.nom_fichier) return null;
  if (ASSET_DOCUMENT.test(row.type_document) && !ASSET_DECLARATION_ONLINE.has(row.type_mandat)) {
    return null;
  }
  return `https://www.hatvp.fr/livraison/dossiers/${row.nom_fichier}`;
}

/** One declarant: every row the open data lists under the same `classement`. */
export type HatvpPerson = {
  classement: string;
  prenom: string;
  nom: string;
  rows: HATVPCSV[];
  /** Rows the HATVP has published: the only ones that become a declaration. */
  published: HATVPCSV[];
  /** Rows filed and awaiting online publication: a deposit date, never a declaration. */
  pending: HATVPCSV[];
};

/**
 * Groups the list by declarant. The former key (first name, last name, parliamentary id) split a
 * person holding a seat and a local office in two, and let the first row decide how the whole
 * group was matched.
 */
export function groupHatvpPersons(records: HATVPCSV[]): HatvpPerson[] {
  const persons = new Map<string, HatvpPerson>();
  for (const row of records) {
    const key = row.classement?.trim() || `${row.prenom}|${row.nom}`;
    let person = persons.get(key);
    if (!person) {
      person = {
        classement: row.classement?.trim() ?? "",
        prenom: row.prenom,
        nom: row.nom,
        rows: [],
        published: [],
        pending: [],
      };
      persons.set(key, person);
    }
    person.rows.push(row);
    if (isPublishedDeclaration(row)) person.published.push(row);
    else if (isPendingDeclaration(row)) person.pending.push(row);
  }
  return [...persons.values()];
}

/** The ids under which a HATVP person may already be stored: `classement`, or the page path. */
export function hatvpIdentityKeys(decl: Pick<HATVPCSV, "classement" | "url_dossier">): string[] {
  return [decl.classement, decl.url_dossier?.replace(/^\//, "")].filter((key): key is string =>
    Boolean(key && key.trim())
  );
}

/** Lookup keys for the Assemblée or Sénat identifier of a row, under both stored spellings. */
export function parliamentIdentityKeys(
  row: Pick<HATVPCSV, "type_mandat" | "id_origine">
): string[] {
  const id = row.id_origine?.trim();
  if (!id) return [];
  // The Assemblée stores "PA841729" where the HATVP gives "841729".
  if (row.type_mandat === "depute") return [`AN:PA${id}`, `AN:${id}`];
  // The Sénat matricule is stored with or without its final letter.
  if (row.type_mandat === "senateur")
    return [`SENAT:${id}`, `SENAT:${id.replace(/[A-Za-z]$/, "")}`];
  return [];
}

/** Same person's name whatever the case, the accents, the hyphens or the apostrophes. */
export function hatvpNameKey(firstName: string, lastName: string): string {
  // Written here, not imported from name-matching: that module opens a database connection.
  return `${firstName} ${lastName}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['\u2019\u2018\u2013-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type KnownPolitician = {
  id: string;
  birthDate: Date | null;
  mandates: Array<{ type: MandateType; departmentCode: string | null }>;
};

export type HatvpIdentityIndex = {
  /** HATVP identifier (`classement` or page path) to politician. */
  byHatvpId: ReadonlyMap<string, string>;
  /** `AN:<id>` or `SENAT:<id>` to politician. */
  byParliamentId: ReadonlyMap<string, string>;
  /** `hatvpNameKey` to every politician bearing that name. */
  byName: ReadonlyMap<string, KnownPolitician[]>;
  /** Politician to the birth date this site holds, for those reachable by an identifier. */
  birthDateById: ReadonlyMap<string, Date>;
};

export type HatvpIdentityProof = "HATVP_ID" | "PARLIAMENT_ID" | "BIRTH_DATE" | "MANDATE";
export type HatvpIdentityRefusal =
  | "NO_NAMESAKE"
  | "BIRTH_DATE_MISMATCH"
  | "NOT_CONFIRMED"
  | "HOMONYMS";

export type HatvpIdentityVerdict =
  | { politicianId: string; proof: HatvpIdentityProof }
  | { politicianId: null; refusal: HatvpIdentityRefusal };

// Compared on the Paris calendar day: a birth date is stored at noon UTC or at Paris midnight
// depending on its source, so two timestamps less than a day apart can name different days.
const sameDay = (a: Date, b: Date) => sameCalendarDay(a, b);

/**
 * True when both dates are known and name different days. An identifier proves who the declarant
 * is, not that the page it points to is still that person alone: a page that absorbed a namesake
 * carries the namesake's birth date, and from then on attracts the namesake's declarations.
 */
export function contradictsBirthDate(known: Date | null, published: Date | null): boolean {
  if (!known || !published) return false;
  return !sameDay(known, published);
}

/** True when the match rests on an identifier, so the birth date was not part of the proof. */
export function isIdentifierProof(proof: HatvpIdentityProof): boolean {
  return proof === "HATVP_ID" || proof === "PARLIAMENT_ID";
}

export type MatchedDeclarant = {
  politicianId: string;
  proof: HatvpIdentityProof;
  /** The birth date the declarant publishes, when the run read it. */
  publishedBirthDate: Date | null;
};

/**
 * Splits the matched declarants between those a run may write and those it must hold back, on
 * the pages where a published birth date contradicts the page's.
 *
 * A contradiction alone does not close the page: the HATVP mistypes dates too (a day and a month
 * swapped), and an identifier remains a proof. What a wrong date on a page does is attract a
 * namesake, so on such a page:
 * - a declarant matched on the birth date or on a mandate is held: that proof leaned on the very
 *   data now in doubt;
 * - when two declarants matched on an identifier publish different birth dates, they are two
 *   people on one page and all are held, since nothing says which of them the page is.
 */
export function partitionMixedPages<T extends MatchedDeclarant>(
  matched: readonly T[],
  mixedPages: ReadonlySet<string>
): { writable: T[]; held: T[] } {
  const identifiedDays = new Map<string, Set<string>>();
  for (const entry of matched) {
    if (!mixedPages.has(entry.politicianId) || !isIdentifierProof(entry.proof)) continue;
    if (!entry.publishedBirthDate) continue;
    const days = identifiedDays.get(entry.politicianId) ?? new Set<string>();
    days.add(parisCalendarDay(entry.publishedBirthDate));
    identifiedDays.set(entry.politicianId, days);
  }

  const writable: T[] = [];
  const held: T[] = [];
  for (const entry of matched) {
    const twoPeople = (identifiedDays.get(entry.politicianId)?.size ?? 0) > 1;
    const mixed = mixedPages.has(entry.politicianId);
    if (mixed && (twoPeople || !isIdentifierProof(entry.proof))) held.push(entry);
    else writable.push(entry);
  }
  return { writable, held };
}

function resolveById(person: HatvpPerson, index: HatvpIdentityIndex): HatvpIdentityVerdict | null {
  for (const row of person.rows) {
    for (const key of hatvpIdentityKeys(row)) {
      const politicianId = index.byHatvpId.get(key);
      if (politicianId) return { politicianId, proof: "HATVP_ID" };
    }
  }
  for (const row of person.rows) {
    for (const key of parliamentIdentityKeys(row)) {
      const politicianId = index.byParliamentId.get(key);
      if (politicianId) return { politicianId, proof: "PARLIAMENT_ID" };
    }
  }
  return null;
}

function holdsDeclaredMandate(politician: KnownPolitician, person: HatvpPerson): boolean {
  return person.rows.some((row) => {
    const types = HATVP_MANDATE_TYPES[row.type_mandat];
    if (!types) return false;
    return politician.mandates.some(
      (mandate) =>
        types.includes(mandate.type) &&
        // A department on one side only says nothing: it must disagree to rule the mandate out.
        (!row.departement || !mandate.departmentCode || row.departement === mandate.departmentCode)
    );
  });
}

/** True when only a birth date can settle the identity: no identifier, at least one namesake. */
export function needsBirthDate(person: HatvpPerson, index: HatvpIdentityIndex): boolean {
  if (resolveById(person, index)) return false;
  return (index.byName.get(hatvpNameKey(person.prenom, person.nom))?.length ?? 0) > 0;
}

/**
 * @param birthDate the declarant's birth date as the HATVP publishes it, null when no published
 *   file gives one.
 */
export function resolveHatvpIdentity(
  person: HatvpPerson,
  index: HatvpIdentityIndex,
  birthDate: Date | null
): HatvpIdentityVerdict {
  const byId = resolveById(person, index);
  if (byId) return byId;

  const namesakes = index.byName.get(hatvpNameKey(person.prenom, person.nom)) ?? [];
  if (namesakes.length === 0) return { politicianId: null, refusal: "NO_NAMESAKE" };

  let undated = namesakes;
  if (birthDate) {
    const born = namesakes.filter((p) => p.birthDate && sameDay(p.birthDate, birthDate));
    if (born.length === 1) return { politicianId: born[0]!.id, proof: "BIRTH_DATE" };
    if (born.length > 1) return { politicianId: null, refusal: "HOMONYMS" };
    // A namesake born another day is someone else. Only those with no known birth date remain.
    undated = namesakes.filter((p) => !p.birthDate);
    if (undated.length === 0) return { politicianId: null, refusal: "BIRTH_DATE_MISMATCH" };
  }

  const holders = undated.filter((p) => holdsDeclaredMandate(p, person));
  if (holders.length === 1) return { politicianId: holders[0]!.id, proof: "MANDATE" };
  if (holders.length > 1) return { politicianId: null, refusal: "HOMONYMS" };
  return { politicianId: null, refusal: "NOT_CONFIRMED" };
}

/** Reads `<dateNaissance>31/12/1970</dateNaissance>` from a published declaration. */
export function parseHatvpBirthDate(xml: string): Date | null {
  const match = /<dateNaissance>\s*(\d{2})\/(\d{2})\/(\d{4})/.exec(xml);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1])));
  return Number.isNaN(date.getTime()) ? null : date;
}

export type HatvpUnmatched = {
  name: string;
  typesMandat: string[];
  refusal: HatvpIdentityRefusal;
  publishedDeclarations: number;
  national: boolean;
};

/** Mandates whose holders this site is meant to know all of: a miss there is a defect. */
const NATIONAL_TYPES = new Set(["depute", "senateur", "europe", "gouvernement", "president"]);

export function isNationalDeclarant(person: HatvpPerson): boolean {
  return person.rows.some((row) => NATIONAL_TYPES.has(row.type_mandat));
}

/**
 * Share of national declarants with a published declaration that the sync may leave unlinked.
 * Measured at 0 of 717 parliamentarians on 2026-12-07; local declarants are left out because
 * most of them are, rightly, unknown to this site.
 */
export const MAX_UNMATCHED_NATIONAL_RATE = 0.05;

export function unmatchedNationalRate(matched: number, unmatched: number): number {
  const total = matched + unmatched;
  return total === 0 ? 0 : unmatched / total;
}

/** Unmatched declarants per `type_mandat` and reason, for the report. */
export function summarizeUnmatched(
  unmatched: HatvpUnmatched[]
): Record<string, Partial<Record<HatvpIdentityRefusal, number>>> {
  const summary: Record<string, Partial<Record<HatvpIdentityRefusal, number>>> = {};
  for (const entry of unmatched) {
    for (const type of entry.typesMandat) {
      const row = (summary[type] ??= {});
      row[entry.refusal] = (row[entry.refusal] ?? 0) + 1;
    }
  }
  return summary;
}
