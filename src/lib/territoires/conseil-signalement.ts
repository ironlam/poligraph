import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { z } from "zod";
import {
  CONSEIL_DOCUMENTS,
  CONSEIL_DOCUMENT_LABELS,
  CONSEIL_ORDRE_DU_JOUR_AVANCE_JOURS,
  CONSEIL_SEANCE_DATE_MIN,
  CONSEIL_SIGNALEMENT_CLE,
  type ConseilDocument,
} from "@/config/conseil-municipal";

export { CONSEIL_DOCUMENTS, type ConseilDocument };

/**
 * Rules of a citizen report on a session of the municipal council (pages « conseil municipal »).
 * Pure: the service that writes the drafts calls these checks in its transaction.
 */

const URL_MAX = 500;

/**
 * A document address a person may open safely: https, a public host name, no credentials, no
 * port. Refused: an IP address, `localhost`, a host without a dot. The page links it with
 * `rel="nofollow ugc"`; nothing on the server ever fetches it.
 */
export function isAdresseDocument(value: string): boolean {
  if (value.length > URL_MAX) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  if (isIP(host.replace(/^\[|\]$/g, "")) !== 0) return false;
  if (!host.includes(".") || host.endsWith(".") || host === "localhost") return false;
  return /^[a-z0-9.-]+$/.test(host);
}

/** The address without its fragment: two links to the same document are one document. */
export function normaliserAdresse(value: string): string {
  const url = new URL(value);
  url.hash = "";
  return url.href;
}

const champAdresse = z
  .string()
  .trim()
  .max(URL_MAX)
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => v === undefined || isAdresseDocument(v), {
    message: "Adresse invalide : un lien https vers le document officiel est attendu",
  });

const jour = z.iso.date();

/** The body the form sends. Strict: an unknown field refuses the whole body. */
export const conseilSignalementSchema = z.strictObject({
  commune: z.string().regex(/^(?:\d{5}|2[AB]\d{3})$/),
  seance: jour,
  documents: z.strictObject({
    ORDRE_DU_JOUR: champAdresse,
    LISTE_DELIBERATIONS: champAdresse,
    PROCES_VERBAL: champAdresse,
    VIDEO: champAdresse,
  }),
  /** Trap field: invisible to a person, filled by most robots. */
  website: z.string().max(200).optional(),
  /** Milliseconds between the display of the form and its sending, measured by the browser. */
  delaiMs: z.number().int().min(0).max(86_400_000).optional(),
});

export type ConseilSignalementInput = z.infer<typeof conseilSignalementSchema>;

export interface DocumentSignale {
  document: ConseilDocument;
  url: string;
}

/** The documents the body names, in the fixed order, with their normalised address. */
export function documentsSignales(input: ConseilSignalementInput): DocumentSignale[] {
  return CONSEIL_DOCUMENTS.flatMap((document) => {
    const url = input.documents[document];
    return url ? [{ document, url: normaliserAdresse(url) }] : [];
  });
}

const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export type DateSeanceVerdict = "OK" | "TROP_ANCIENNE" | "FUTURE";

/**
 * A session is dated between CONSEIL_SEANCE_DATE_MIN and today. An agenda alone may date a
 * session to come, within CONSEIL_ORDRE_DU_JOUR_AVANCE_JOURS: it is published before.
 */
export function verdictDateSeance(
  seance: string,
  documents: readonly ConseilDocument[],
  aujourdhui: string
): DateSeanceVerdict {
  if (seance < CONSEIL_SEANCE_DATE_MIN) return "TROP_ANCIENNE";
  const agendaSeul = documents.length > 0 && documents.every((d) => d === "ORDRE_DU_JOUR");
  const limite = agendaSeul ? addDays(aujourdhui, CONSEIL_ORDRE_DU_JOUR_AVANCE_JOURS) : aujourdhui;
  return seance > limite ? "FUTURE" : "OK";
}

/** Idempotence on (commune, session, kind of document, address): never drafted twice. */
export function conseilDedupeKey(commune: string, seance: string, doc: DocumentSignale): string {
  const empreinte = createHash("sha256").update(doc.url).digest("hex").slice(0, 32);
  // The session date is part of the identity: a link rejected for a wrong date can be reported
  // again with the right one.
  return `${CONSEIL_SIGNALEMENT_CLE}${commune}:${seance}:${doc.document}:${empreinte}`;
}

/** Host of an address, without `www.`. */
export function hoteAffiche(url: string): string {
  return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
}

/**
 * True when the document sits on the official site the Annuaire de l'administration lists for
 * the commune, or on one of its subdomains. Shown to the reviewer as a help, never a decision:
 * many communes publish on a platform of their own provider.
 */
export function estSurSiteOfficiel(url: string, siteWeb: string | null | undefined): boolean {
  if (!siteWeb) return false;
  let officiel: string;
  try {
    officiel = hoteAffiche(siteWeb);
  } catch {
    return false;
  }
  const hote = hoteAffiche(url);
  return hote === officiel || hote.endsWith(`.${officiel}`);
}

/** Label shown as the source of a published document. */
export function libelleSourceDocument(document: ConseilDocument, url: string): string {
  return `${CONSEIL_DOCUMENT_LABELS[document]} (${hoteAffiche(url)})`;
}

export interface SeanceDocuments<T extends { document: ConseilDocument }> {
  /** ISO date of the session. */
  date: string;
  documents: T[];
}

/**
 * Published documents grouped by session, the most recent first, the documents of a session in
 * the fixed order of CONSEIL_DOCUMENTS.
 */
export function grouperParSeance<T extends { date: string; document: ConseilDocument }>(
  rows: readonly T[],
  limite: number
): { seances: SeanceDocuments<T>[]; tronque: boolean } {
  const parDate = new Map<string, T[]>();
  for (const row of rows) {
    const liste = parDate.get(row.date);
    if (liste) liste.push(row);
    else parDate.set(row.date, [row]);
  }
  const ordre = (d: ConseilDocument) => CONSEIL_DOCUMENTS.indexOf(d);
  const seances = [...parDate.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, documents]) => ({
      date,
      documents: [...documents].sort((a, b) => ordre(a.document) - ordre(b.document)),
    }));
  return { seances: seances.slice(0, limite), tronque: seances.length > limite };
}
