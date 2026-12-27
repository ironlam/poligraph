import { z } from "zod";
import type { Prisma } from "@/generated/prisma";
import { isVerifiedAffairPressUrl } from "@/config/affair-sources";
import { isCandidatSiteUrl } from "@/config/candidats-sites";
import { hoteHttps } from "@/config/veille-sources";
import { revalidateTags } from "@/lib/cache";
import { db } from "@/lib/db";
import { getElectionIdBySlug } from "@/lib/elections/election-id";
import type { RequestMeta } from "@/lib/security/audit";
import {
  VEILLE_MOTIFS_REJET,
  type VeilleMotifRejet,
} from "@/lib/security/schemas/veille-relecture";
import { parseEvenementPayload } from "@/lib/territoires/evenements";
import {
  codeDepartementDeLaCommune,
  departementDeLaCommune,
  fluxRendezVousTag,
  RENDEZ_VOUS_ELECTION,
  rendezVousTag,
} from "@/lib/territoires/rendez-vous-liens";

/**
 * Public meetings of the presidential candidates (Territoires v2, D30). A person types what the
 * official site of the campaign announces; it lands as a DRAFT `TerritoireEvenement` of the
 * commune, tied to the candidacy, and only a person publishes it. Nothing here reads a site.
 */

/** Every meeting carries this at the head of its `dedupeKey`. */
export const RENDEZ_VOUS_CLE = "rdv:";

const INSEE = /^(?:[0-9]{5}|2[AB][0-9]{3})$/;
const jour = () => new Date().toISOString().slice(0, 10);

/** Strict: an unknown field refuses the whole body. A date to come is the normal case. */
export const rendezVousSchema = z.strictObject({
  candidacyId: z.string().regex(/^[a-z0-9]{10,40}$/),
  /** Name of the commune, or its INSEE code when several communes share the name. */
  commune: z.string().trim().min(1).max(120),
  occurredOn: z.iso
    .date()
    .refine((d) => d >= "2026-01-01" && d <= `${Number(jour().slice(0, 4)) + 1}-12-31`, {
      message: "Date hors de la campagne",
    }),
  forme: z.enum(["REUNION_PUBLIQUE", "MEETING", "DEPLACEMENT"]),
  /** Page of the official site that announces the meeting. */
  sourceUrl: z.url().max(500),
});

export type RendezVousInput = z.infer<typeof rendezVousSchema>;

export type RendezVousResult =
  | { ok: true; id: string }
  | { ok: false; httpStatus: 400 | 404 | 409; message: string };

const refus = (httpStatus: 400 | 404 | 409, message: string): RendezVousResult => ({
  ok: false,
  httpStatus,
  message,
});

export async function creerBrouillonRendezVous(
  input: RendezVousInput,
  meta: RequestMeta
): Promise<RendezVousResult> {
  const electionId = await getElectionIdBySlug(RENDEZ_VOUS_ELECTION);
  const candidature = electionId
    ? await db.candidacy.findFirst({
        where: { id: input.candidacyId, electionId },
        select: { candidateName: true, politician: { select: { slug: true } } },
      })
    : null;
  if (!candidature?.politician) return refus(400, "Cette candidature n'existe pas.");
  // The site of one campaign is a source for that candidate only.
  if (!isCandidatSiteUrl(input.sourceUrl, candidature.politician.slug)) {
    return refus(400, "Cette adresse n'est pas le site officiel admis pour cette candidature.");
  }

  const communes = await db.commune.findMany({
    where: INSEE.test(input.commune.toUpperCase())
      ? { id: input.commune.toUpperCase() }
      : { name: { equals: input.commune, mode: "insensitive" } },
    orderBy: { population: "desc" },
    take: 6,
    select: { id: true, name: true },
  });
  const [commune] = communes;
  if (!commune) return refus(400, "Commune introuvable : vérifiez le nom ou saisissez son code.");
  if (communes.length > 1) {
    const liste = communes
      .map((c) => `${c.name} (${c.id}, ${departementDeLaCommune(c.id) ?? "?"})`)
      .join(" ; ");
    return refus(400, `Plusieurs communes portent ce nom. Saisissez le code INSEE : ${liste}.`);
  }

  const prefixe = `${RENDEZ_VOUS_CLE}${input.candidacyId}:`;
  const dedupeKey = `${prefixe}${input.occurredOn}:${commune.id}`;
  return db.$transaction(async (tx): Promise<RendezVousResult> => {
    // One writer per candidacy at a time: two overlapping calls cannot both read "not known".
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${prefixe}, 0))`;
    const connu = await tx.territoireEvenement.findUnique({
      where: { dedupeKey },
      select: { id: true },
    });
    if (connu) return refus(409, "Ce rendez-vous est déjà enregistré pour cette candidature.");

    const cree = await tx.territoireEvenement.create({
      data: {
        type: "RENDEZ_VOUS_CANDIDAT",
        territoryType: "COM",
        territoryCode: commune.id,
        candidacyId: input.candidacyId,
        occurredOn: new Date(`${input.occurredOn}T00:00:00Z`),
        // Name and place come from the database, never from the form.
        payload: {
          nom: candidature.candidateName,
          forme: input.forme,
          lieu: commune.name,
          confirme: false,
        },
        sourceLabel: `Site de campagne de ${candidature.candidateName}`,
        sourceUrl: input.sourceUrl,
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
          origine: "saisie",
          type: "RENDEZ_VOUS_CANDIDAT",
          candidacyId: input.candidacyId,
          territoryCode: commune.id,
          status: "DRAFT",
          sourceUrl: input.sourceUrl,
        },
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    });
    return { ok: true, id: cree.id };
  });
}

/**
 * What a person does with a meeting. A draft is published under their name or rejected. Once
 * published and past, it can be confirmed by an article of the press register saying it took
 * place: the sentence then turns from "annoncé" to "tenu".
 */
export const rendezVousRelectureSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("PUBLIER"), reviewedBy: z.string().trim().min(1).max(100) }),
  z.strictObject({
    action: z.literal("REJETER"),
    motif: z.enum(Object.keys(VEILLE_MOTIFS_REJET) as [VeilleMotifRejet, ...VeilleMotifRejet[]]),
    detail: z.string().trim().max(500).optional(),
  }),
  z.strictObject({
    action: z.literal("CONFIRMER"),
    presseUrl: z.url().max(500),
    reviewedBy: z.string().trim().min(1).max(100),
  }),
]);

export type RendezVousRelectureInput = z.infer<typeof rendezVousRelectureSchema>;

/**
 * Review of one meeting. Every change lands in AuditLog in the same transaction, and a concurrent
 * change is refused. Publishing refreshes three tags: the candidate's block, the commune's page and
 * the meetings in the RSS feed of its department.
 */
export async function traiterRendezVous(
  id: string,
  input: RendezVousRelectureInput,
  meta: RequestMeta
): Promise<RendezVousResult> {
  const current = await db.territoireEvenement.findFirst({
    where: { id, type: "RENDEZ_VOUS_CANDIDAT", candidacyId: { not: null } },
    select: {
      status: true,
      type: true,
      payload: true,
      territoryCode: true,
      candidacyId: true,
      occurredOn: true,
    },
  });
  if (!current) return refus(404, "Rendez-vous introuvable.");
  const evenement = parseEvenementPayload(current.type, current.payload);

  let data: Prisma.TerritoireEvenementUpdateManyMutationInput;
  let changes: Prisma.InputJsonObject;
  if (input.action === "CONFIRMER") {
    if (current.status !== "PUBLISHED" || evenement?.type !== "RENDEZ_VOUS_CANDIDAT") {
      return refus(409, "Seul un rendez-vous publié se confirme.");
    }
    if (evenement.confirme) return refus(409, "Ce rendez-vous est déjà confirmé.");
    if (current.occurredOn > new Date()) {
      return refus(400, "Un rendez-vous à venir ne se confirme pas.");
    }
    if (hoteHttps(input.presseUrl) === null || !isVerifiedAffairPressUrl(input.presseUrl)) {
      return refus(400, "Cette adresse n'est pas un titre de presse du registre.");
    }
    const { type: _type, ...champs } = evenement;
    data = { payload: { ...champs, confirme: true, presseUrl: input.presseUrl } };
    changes = { confirme: true, presseUrl: input.presseUrl, reviewedBy: input.reviewedBy };
  } else if (current.status !== "DRAFT") {
    return refus(409, "Seul un brouillon se traite ici.");
  } else if (input.action === "PUBLIER") {
    if (!current.territoryCode || !evenement) {
      return refus(409, "Contenu illisible : rejetez le brouillon.");
    }
    data = { status: "PUBLISHED" };
    changes = { from: "DRAFT", to: "PUBLISHED", reviewedBy: input.reviewedBy };
  } else {
    data = { status: "REJECTED" };
    changes = { from: "DRAFT", to: "REJECTED", motif: input.motif, detail: input.detail ?? null };
  }

  const result = await db.$transaction(async (tx): Promise<RendezVousResult> => {
    const { count } = await tx.territoireEvenement.updateMany({
      where: { id, status: current.status },
      data,
    });
    if (count === 0) return refus(409, "Le rendez-vous a changé entre-temps. Rechargez la page.");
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
    return { ok: true, id };
  });

  // A draft or a rejection is not public: nothing to refresh.
  if (result.ok && input.action !== "REJETER") {
    const commune = current.territoryCode!;
    revalidateTags([
      rendezVousTag(current.candidacyId!),
      `territoire:${commune}`,
      fluxRendezVousTag(codeDepartementDeLaCommune(commune)),
    ]);
  }
  return result;
}
