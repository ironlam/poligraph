/**
 * Sitting deputies, read from the Assemblée nationale's own open data (AMO10 archive).
 *
 * The AMO10 archive is rebuilt by the Assemblée every day. It holds one file per sitting deputy
 * (`json/acteur/PA….json`) and one per organ (`json/organe/PO….json`). A change of group, a
 * substitute taking a seat or a resignation shows there the next day, which is what the deputies
 * sync needs: a third-party export can stop being refreshed without saying so.
 *
 * Pure functions only. A deputy's group is read from the group organ uid (PO…), through the
 * crosswalk of `ASSEMBLY_GROUP_ORGANE_REFS`, never from a label.
 */

import { ASSEMBLY_GROUP_ORGANE_REFS } from "@/config/parliamentaryGroups";
import type { DeputeCSV } from "@/services/sync/types";

/** Deputies in office, their active mandates and organs. Published by the Assemblée nationale. */
export const AN_ACTIVE_DEPUTIES_SOURCE_URL =
  "https://data.assemblee-nationale.fr/static/openData/repository/17/amo/deputes_actifs_mandats_actifs_organes/AMO10_deputes_actifs_mandats_actifs_organes.json.zip";

/**
 * Fewer sitting deputies than this means a broken or truncated archive, not by-elections: the
 * Assemblée has 577 seats and rarely more than a handful are vacant. Below it the sync must not
 * close anyone's mandate.
 */
export const MIN_ACTIVE_DEPUTIES = 540;

/** One organ of the archive, as far as the sync needs it. */
export interface AnOrgan {
  uid: string;
  codeType: string;
  libelle: string;
  libelleAbrev: string;
}

export interface ActiveDeputiesParseResult {
  deputies: DeputeCSV[];
  /** Acteur files the parser could not read, with the reason. Each one is a deputy left out. */
  invalid: string[];
}

type UnknownRecord = Record<string, unknown>;

const AN_GROUP_ORGAN_TYPE = "GP";
const AN_CHAMBER_ORGAN_TYPE = "ASSEMBLEE";
const AN_MAIL_DOMAIN = "@assemblee-nationale.fr";

function asRecord(value: unknown): UnknownRecord | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value as UnknownRecord;
}

function text(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim();
}

function asList(value: unknown): unknown[] {
  if (value === null || value === undefined) return [];
  if (Array.isArray(value)) return value;
  return [value];
}

function isCalendarDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Organ uid (PO…) to internal group code, for every legislature of the crosswalk. */
function groupCodeByOrganeRef(): Map<string, string> {
  const codes = new Map<string, string>();
  for (const [code, refs] of Object.entries(ASSEMBLY_GROUP_ORGANE_REFS)) {
    for (const ref of refs) codes.set(ref.organeRef, code);
  }
  return codes;
}

/** Reads one organ file of the archive. Anything that is not an organ gives null. */
export function parseAnOrgan(raw: unknown): AnOrgan | null {
  const organe = asRecord(asRecord(raw)?.organe);
  if (!organe) return null;
  const uid = text(organe.uid);
  if (!uid) return null;
  return {
    uid,
    codeType: text(organe.codeType),
    libelle: text(organe.libelle),
    libelleAbrev: text(organe.libelleAbrev),
  };
}

/** Electronic addresses of one type label ("Mèl", "Twitter", …), in source order. */
function electronicAddresses(acteur: UnknownRecord, typeLibelle: string): string[] {
  const adresses = asList(asRecord(acteur.adresses)?.adresse);
  const values: string[] = [];
  for (const item of adresses) {
    const adresse = asRecord(item);
    if (!adresse || text(adresse.typeLibelle) !== typeLibelle) continue;
    const value = text(adresse.valElec);
    if (value) values.push(value);
  }
  return values;
}

/** The official mailbox first: a deputy may also publish a personal or party one. */
function officialMail(acteur: UnknownRecord): string {
  const mails = electronicAddresses(acteur, "Mèl");
  const official = mails.find((mail) => mail.toLowerCase().endsWith(AN_MAIL_DOMAIN));
  return official ?? mails[0] ?? "";
}

function readActeur(
  raw: unknown,
  organs: ReadonlyMap<string, AnOrgan>,
  groupCodes: ReadonlyMap<string, string>
): DeputeCSV | string {
  const acteur = asRecord(asRecord(raw)?.acteur);
  if (!acteur) return "fichier sans acteur";

  const uid = acteur.uid;
  const id = text(asRecord(uid)?.["#text"] ?? uid);
  if (!id) return "acteur sans uid";

  const etatCivil = asRecord(acteur.etatCivil);
  const ident = asRecord(etatCivil?.ident);
  const naissance = asRecord(etatCivil?.infoNaissance);
  const prenom = text(ident?.prenom);
  const nom = text(ident?.nom);
  if (!prenom || !nom) return `${id} : nom ou prénom absent`;

  const mandats = asList(asRecord(acteur.mandats)?.mandat)
    .map(asRecord)
    .filter((mandat): mandat is UnknownRecord => mandat !== null)
    // AMO10 lists active mandates only; an end date still present means it is over.
    .filter((mandat) => !text(mandat.dateFin));

  const seat = mandats.find((mandat) => text(mandat.typeOrgane) === AN_CHAMBER_ORGAN_TYPE);
  if (!seat) return `${id} : aucun mandat de député en cours`;
  const lieu = asRecord(asRecord(seat.election)?.lieu);
  const circo = text(lieu?.numCirco);
  const departementCode = text(lieu?.numDepartement).toUpperCase();
  if (!circo || !departementCode) return `${id} : circonscription absente`;
  // Without it the sync would date the mandate from the day it runs.
  const datePriseFonction = text(asRecord(seat.mandature)?.datePriseFonction);
  if (!isCalendarDay(datePriseFonction)) return `${id} : date de prise de fonction absente`;

  // A group president also holds a plain membership in the same group: count organs, not rows.
  const groupRefs = [
    ...new Set(
      mandats
        .filter((mandat) => text(mandat.typeOrgane) === AN_GROUP_ORGAN_TYPE)
        .map((mandat) => text(asRecord(mandat.organes)?.organeRef))
        .filter(Boolean)
    ),
  ];
  if (groupRefs.length > 1) return `${id} : plusieurs groupes en cours (${groupRefs.join(", ")})`;

  let groupe = "";
  let groupeAbrev = "";
  const groupRef = groupRefs[0];
  if (groupRef) {
    const organ = organs.get(groupRef);
    groupeAbrev = groupCodes.get(groupRef) ?? organ?.libelleAbrev ?? "";
    groupe = organ?.libelle ?? "";
    if (!groupeAbrev) return `${id} : groupe ${groupRef} inconnu`;
  }

  return {
    id,
    legislature: text(seat.legislature),
    civ: text(ident?.civ),
    nom,
    prenom,
    villeNaissance: text(naissance?.villeNais),
    naissance: text(naissance?.dateNais),
    age: "",
    groupe,
    groupeAbrev,
    departementNom: text(lieu?.departement),
    departementCode,
    circo,
    datePriseFonction,
    job: text(asRecord(acteur.profession)?.libelleCourant),
    mail: officialMail(acteur),
    twitter: electronicAddresses(acteur, "Twitter")[0] ?? "",
    facebook: electronicAddresses(acteur, "Facebook")[0] ?? "",
    website: electronicAddresses(acteur, "Site internet")[0] ?? "",
    nombreMandats: "",
    experienceDepute: "",
    scoreParticipation: "",
    scoreParticipationSpecialite: "",
    scoreLoyaute: "",
    scoreMajorite: "",
    dateMaj: "",
  };
}

/**
 * Reads the acteur files of the AMO10 archive into deputy records, with their current group.
 *
 * `organs` must hold the organ files of the same archive: a group missing from the crosswalk is
 * still read, under the abbreviation the Assemblée gives it.
 */
export function parseAnActiveDeputies(
  acteurs: readonly unknown[],
  organs: ReadonlyMap<string, AnOrgan>
): ActiveDeputiesParseResult {
  const groupCodes = groupCodeByOrganeRef();
  const result: ActiveDeputiesParseResult = { deputies: [], invalid: [] };
  for (const raw of acteurs) {
    const read = readActeur(raw, organs, groupCodes);
    if (typeof read === "string") result.invalid.push(read);
    else result.deputies.push(read);
  }
  return result;
}
