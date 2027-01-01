import type { Prisma } from "@/generated/prisma";
import {
  CONSEIL_BROUILLONS_PAR_COMMUNE,
  CONSEIL_PAGE_MIN_POPULATION,
  CONSEIL_SIGNALEMENT_CAP_HEURE,
  CONSEIL_SIGNALEMENT_CLE,
  CONSEIL_SIGNALEMENT_FENETRE_MS,
  type ConseilMotifRejet,
} from "@/config/conseil-municipal";
import { aUneMairie } from "@/config/territoires-agir";
import { purgeCommunePages } from "@/lib/cache";
import { db } from "@/lib/db";
import type { RequestMeta } from "@/lib/security/audit";
import {
  conseilDedupeKey,
  documentsSignales,
  libelleSourceDocument,
  verdictDateSeance,
  type ConseilSignalementInput,
} from "@/lib/territoires/conseil-signalement";
import { parseEvenementPayload } from "@/lib/territoires/evenements";

/**
 * Writes of the citizen reports on municipal council sessions. A report only ever leaves DRAFT
 * events: a person publishes or rejects each document in the admin. Nothing of the contributor is
 * stored, neither address nor IP: the audit row says a citizen wrote, nothing more.
 */

/** Global lock of the reports: the cap is counted and the drafts written under it. */
const VERROU = "conseil-signalement-cap";

export const EVENEMENT_DOCUMENT_CONSEIL = "DOCUMENT_CONSEIL_MUNICIPAL";

export type SignalementResultat =
  | { statut: "RECU"; crees: number; connus: number }
  | { statut: "AUCUN_DOCUMENT" | "DATE_TROP_ANCIENNE" | "DATE_FUTURE" }
  | { statut: "COMMUNE_HORS_ESSAI" | "FILE_COMMUNE_PLEINE" | "PLAFOND" };

export async function creerSignalementConseil(
  input: ConseilSignalementInput,
  aujourdhui: string = new Date().toISOString().slice(0, 10)
): Promise<SignalementResultat> {
  const documents = documentsSignales(input);
  if (documents.length === 0) return { statut: "AUCUN_DOCUMENT" };
  const date = verdictDateSeance(
    input.seance,
    documents.map((d) => d.document),
    aujourdhui
  );
  if (date === "TROP_ANCIENNE") return { statut: "DATE_TROP_ANCIENNE" };
  if (date === "FUTURE") return { statut: "DATE_FUTURE" };

  const commune = await db.commune.findUnique({
    where: { id: input.commune },
    select: { id: true, population: true, departmentCode: true },
  });
  // Same perimeter as the conseil page, which answers 404 outside it.
  if (
    !commune ||
    (commune.population ?? 0) < CONSEIL_PAGE_MIN_POPULATION ||
    !aUneMairie(commune.departmentCode)
  ) {
    return { statut: "COMMUNE_HORS_ESSAI" };
  }

  return db.$transaction(async (tx): Promise<SignalementResultat> => {
    // Transaction lock, released at COMMIT: it holds behind a transaction-mode pooler. Without it
    // a burst of simultaneous reports would all read the same count under the cap.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${VERROU}, 0))`;

    // No index leads on type or createdAt: this scans the table, 68 000 rows on 2027-01-01
    // (some 20 ms), once per accepted form. Past 500 000 rows, add a partial index on
    // ("createdAt") WHERE type = 'DOCUMENT_CONSEIL_MUNICIPAL'.
    const recents = await tx.territoireEvenement.count({
      where: {
        type: EVENEMENT_DOCUMENT_CONSEIL,
        territoryType: "COM",
        dedupeKey: { startsWith: CONSEIL_SIGNALEMENT_CLE },
        createdAt: { gte: new Date(Date.now() - CONSEIL_SIGNALEMENT_FENETRE_MS) },
      },
    });
    if (recents >= CONSEIL_SIGNALEMENT_CAP_HEURE) return { statut: "PLAFOND" };

    // The territory columns lead the table's index: this reads the rows of one commune.
    const enAttente = await tx.territoireEvenement.count({
      where: {
        territoryType: "COM",
        territoryCode: commune.id,
        status: "DRAFT",
        type: EVENEMENT_DOCUMENT_CONSEIL,
      },
    });
    if (enAttente >= CONSEIL_BROUILLONS_PAR_COMMUNE) return { statut: "FILE_COMMUNE_PLEINE" };

    const cles = documents.map((doc) => ({
      doc,
      dedupeKey: conseilDedupeKey(commune.id, input.seance, doc),
    }));
    const connues = new Set(
      (
        await tx.territoireEvenement.findMany({
          where: { dedupeKey: { in: cles.map((c) => c.dedupeKey) } },
          select: { dedupeKey: true },
        })
      ).map((r) => r.dedupeKey)
    );
    const nouveaux = cles.filter((c) => !connues.has(c.dedupeKey));
    // The batch counts against the hourly cap too, not only the rows already written.
    if (recents + nouveaux.length > CONSEIL_SIGNALEMENT_CAP_HEURE) return { statut: "PLAFOND" };
    // All or nothing: a partial save would confirm links that never reach the review queue.
    if (enAttente + nouveaux.length > CONSEIL_BROUILLONS_PAR_COMMUNE) {
      return { statut: "FILE_COMMUNE_PLEINE" };
    }

    for (const { doc, dedupeKey } of nouveaux) {
      const cree = await tx.territoireEvenement.create({
        data: {
          type: EVENEMENT_DOCUMENT_CONSEIL,
          territoryType: "COM",
          territoryCode: commune.id,
          occurredOn: new Date(`${input.seance}T00:00:00Z`),
          payload: { document: doc.document },
          sourceLabel: libelleSourceDocument(doc.document, doc.url),
          sourceUrl: doc.url,
          status: "DRAFT",
          dedupeKey,
        },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          action: "CREATE",
          entityType: "TerritoireEvenement",
          entityId: cree.id,
          changes: {
            origine: "citoyen",
            type: EVENEMENT_DOCUMENT_CONSEIL,
            territoryCode: commune.id,
            document: doc.document,
            status: "DRAFT",
          },
          userId: "citoyen",
        },
      });
    }
    return { statut: "RECU", crees: nouveaux.length, connus: cles.length - nouveaux.length };
  });
}

export type RelectureConseilInput =
  | { action: "PUBLIER"; reviewedBy: string }
  | { action: "REJETER"; motif: ConseilMotifRejet; detail?: string };

export type RelectureConseilResultat =
  | { ok: true }
  | { ok: false; message: "INTROUVABLE" | "DEJA_TRAITE" | "ILLISIBLE" | "CONCURRENT" };

/**
 * Publishes or rejects one reported document. Only a DRAFT of a citizen report is acted on, and
 * the change and its audit row land in one transaction. Publishing purges the pages of the
 * commune (its data readers and its CDN copies, conseil page included); a rejection touches no
 * public page.
 */
export async function traiterSignalementConseil(
  id: string,
  input: RelectureConseilInput,
  meta: RequestMeta
): Promise<RelectureConseilResultat> {
  const current = await db.territoireEvenement.findFirst({
    where: {
      id,
      type: EVENEMENT_DOCUMENT_CONSEIL,
      dedupeKey: { startsWith: CONSEIL_SIGNALEMENT_CLE },
    },
    select: { status: true, type: true, territoryCode: true, payload: true },
  });
  if (!current) return { ok: false, message: "INTROUVABLE" };
  if (current.status !== "DRAFT") return { ok: false, message: "DEJA_TRAITE" };
  if (
    input.action === "PUBLIER" &&
    (!current.territoryCode || !parseEvenementPayload(current.type, current.payload))
  ) {
    return { ok: false, message: "ILLISIBLE" };
  }

  const status = input.action === "PUBLIER" ? "PUBLISHED" : "REJECTED";
  const changes: Prisma.InputJsonObject =
    input.action === "PUBLIER"
      ? {
          from: "DRAFT",
          to: status,
          territoryCode: current.territoryCode,
          reviewedBy: input.reviewedBy,
        }
      : { from: "DRAFT", to: status, motif: input.motif, detail: input.detail ?? null };

  const ok = await db.$transaction(async (tx) => {
    const { count } = await tx.territoireEvenement.updateMany({
      where: { id, status: "DRAFT" },
      data: { status },
    });
    if (count === 0) return false;
    await tx.auditLog.create({
      data: {
        action: input.action,
        entityType: "TerritoireEvenement",
        entityId: id,
        changes,
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    });
    return true;
  });
  if (!ok) return { ok: false, message: "CONCURRENT" };

  if (input.action === "PUBLIER" && current.territoryCode) {
    const commune = await db.commune.findUnique({
      where: { id: current.territoryCode },
      select: { name: true },
    });
    if (commune) purgeCommunePages(current.territoryCode, commune.name);
  }
  return { ok: true };
}
