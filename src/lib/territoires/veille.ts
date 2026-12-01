import { createHash } from "node:crypto";
import { z } from "zod";
import { DEPARTMENTS } from "@/config/departments";
import { REGIONS } from "@/config/regions";
import { isVeilleSourceUrl } from "@/config/veille-sources";
import { db } from "@/lib/db";
import type { RequestMeta } from "@/lib/security/audit";

/**
 * Write side of the territorial watch (Territoires v2, D27): the one thing a routine may do is
 * leave a DRAFT `TerritoireEvenement` for a person to review. Nothing here publishes.
 */

/** Read from the database on every call, never from a cache. Absent or off: nothing is written. */
export const VEILLE_FLAG = "veille-ecriture";
/** Every event the watch wrote carries this at the head of its `dedupeKey`. */
export const VEILLE_CLE = "veille:";
/** Drafts one territory may receive per UTC day. */
export const VEILLE_PLAFOND_JOUR = 5;

const jour = z.iso.date().refine((d) => d <= new Date().toISOString().slice(0, 10), {
  message: "Date dans le futur",
});

/** Strict at every level: an unknown field, `status` included, refuses the whole body. */
export const veilleBrouillonSchema = z.strictObject({
  territoryType: z.enum(["DEP", "REG"]),
  territoryCode: z.string().regex(/^[0-9AB]{2,3}$/),
  /** Date of the fact, as the source page gives it. */
  occurredOn: jour,
  sourceUrl: z.url().max(500),
  sourceLabel: z.string().trim().min(1).max(120),
  evenement: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("SEANCE_CONSEIL") }),
    z.strictObject({
      type: z.literal("BUDGET_ADOPTE"),
      exercice: z.number().int().min(2020).max(2100),
    }),
  ]),
});

export type VeilleBrouillon = z.infer<typeof veilleBrouillonSchema>;

export type VeilleResultat =
  | { statut: "CREE" | "DEJA_CONNU"; id: string }
  | { statut: "COUPEE" | "TERRITOIRE_INCONNU" | "SOURCE_REFUSEE" | "PLAFOND" };

function territoireExiste(type: "DEP" | "REG", code: string): boolean {
  return type === "DEP" ? code in DEPARTMENTS : REGIONS.some((r) => r.code === code);
}

/** Idempotence on (territory, type, source address): the fragment of the address is ignored. */
export function veilleDedupeKey(
  input: Pick<VeilleBrouillon, "territoryType" | "territoryCode" | "sourceUrl"> & {
    evenement: { type: string };
  }
): string {
  const url = new URL(input.sourceUrl);
  url.hash = "";
  const empreinte = createHash("sha256").update(url.href).digest("hex").slice(0, 32);
  return `${veillePrefixe(input)}${input.evenement.type}:${empreinte}`;
}

const veillePrefixe = (input: Pick<VeilleBrouillon, "territoryType" | "territoryCode">) =>
  `${VEILLE_CLE}${input.territoryType}:${input.territoryCode}:`;

/**
 * `origine` says who is writing. The routine ("veille") answers to the kill switch and to the
 * daily cap. A person typing in the admin ("saisie") answers to neither: both exist to contain a
 * machine that reads pages. Nor does the sync of the open-data portals ("synchro"), which applies
 * a fixed rule to dated rows. Everything else is the same for all three, the source register and
 * idempotence included.
 */
export async function creerBrouillonVeille(
  input: VeilleBrouillon,
  meta: RequestMeta,
  origine: "veille" | "saisie" | "synchro" = "veille"
): Promise<VeilleResultat> {
  const machine = origine === "veille";
  if (machine) {
    const flag = await db.featureFlag.findUnique({
      where: { name: VEILLE_FLAG },
      select: { enabled: true },
    });
    if (!flag?.enabled) return { statut: "COUPEE" };
  }

  const { territoryType, territoryCode } = input;
  if (!territoireExiste(territoryType, territoryCode)) return { statut: "TERRITOIRE_INCONNU" };
  if (!isVeilleSourceUrl(input.sourceUrl, territoryType, territoryCode)) {
    return { statut: "SOURCE_REFUSEE" };
  }

  const dedupeKey = veilleDedupeKey(input);
  const prefixe = veillePrefixe(input);
  // The council is the territory's own: the caller does not get to name another one.
  const conseil = territoryType === "DEP" ? "DEPARTEMENTAL" : "REGIONAL";
  const { type, ...champs } = input.evenement;
  const debutJour = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);

  return db.$transaction(async (tx): Promise<VeilleResultat> => {
    // One writer per territory at a time, until the transaction ends: without it two overlapping
    // calls both read "not known" and "under the cap" before either of them writes.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${prefixe}, 0))`;

    const connu = await tx.territoireEvenement.findUnique({
      where: { dedupeKey },
      select: { id: true },
    });
    if (connu) return { statut: "DEJA_CONNU", id: connu.id };

    // The territory columns lead the table's index: the count reads the rows of one territory,
    // a handful for a department or a region, and never scans on the key prefix.
    if (machine) {
      const duJour = await tx.territoireEvenement.count({
        where: {
          territoryType,
          territoryCode,
          dedupeKey: { startsWith: prefixe },
          createdAt: { gte: debutJour },
        },
      });
      if (duJour >= VEILLE_PLAFOND_JOUR) return { statut: "PLAFOND" };
    }

    const cree = await tx.territoireEvenement.create({
      data: {
        type,
        territoryType,
        territoryCode,
        occurredOn: new Date(`${input.occurredOn}T00:00:00Z`),
        payload: { ...champs, conseil },
        sourceLabel: input.sourceLabel,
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
          origine,
          type,
          territoryType,
          territoryCode,
          status: "DRAFT",
          sourceUrl: input.sourceUrl,
        },
        ...(origine !== "saisie" && { userId: origine }),
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    });
    return { statut: "CREE", id: cree.id };
  });
}
