import type { Prisma } from "@/generated/prisma";
import { DEPARTMENTS } from "@/config/departments";
import { getRegionByCode } from "@/config/regions";
import { isVeilleSourceUrl } from "@/config/veille-sources";
import { revalidateTags } from "@/lib/cache";
import { db } from "@/lib/db";
import type { RequestMeta } from "@/lib/security/audit";
import type { VeilleRelectureInput } from "@/lib/security/schemas/veille-relecture";
import { parseEvenementPayload } from "@/lib/territoires/evenements";
import { VEILLE_CLE, veilleDedupeKey } from "@/lib/territoires/veille";

/**
 * Review of the drafts left by the territorial watch (Territoires v2, D27). Only a person
 * publishes, and only a DRAFT is acted on. Every change lands in AuditLog in the same
 * transaction; a concurrent change is refused rather than overwritten.
 *
 * Publishing refreshes one tag, the territory's own: its page and its RSS feed both read it.
 */

export type VeilleRelectureResult =
  | { ok: true; id: string }
  | { ok: false; httpStatus: 400 | 404 | 409; message: string };

type Territoire = "DEP" | "REG";

export async function traiterBrouillonVeille(
  id: string,
  input: VeilleRelectureInput,
  meta: RequestMeta
): Promise<VeilleRelectureResult> {
  const current = await db.territoireEvenement.findFirst({
    where: { id, dedupeKey: { startsWith: VEILLE_CLE } },
    select: {
      status: true,
      type: true,
      territoryType: true,
      territoryCode: true,
      payload: true,
      sourceUrl: true,
    },
  });
  if (!current) return { ok: false, httpStatus: 404, message: "Brouillon introuvable." };
  if (current.status !== "DRAFT") {
    return { ok: false, httpStatus: 409, message: "Seul un brouillon se traite ici." };
  }

  let data: Prisma.TerritoireEvenementUpdateManyMutationInput;
  let changes: Prisma.InputJsonObject;
  if (input.action === "RATTACHER") {
    const { territoryType, territoryCode } = input;
    const existe =
      territoryType === "DEP"
        ? territoryCode in DEPARTMENTS
        : getRegionByCode(territoryCode) !== null;
    if (!existe) return { ok: false, httpStatus: 400, message: "Ce territoire n'existe pas." };
    // A collectivity's own site is a source for that collectivity only.
    if (!isVeilleSourceUrl(current.sourceUrl, territoryType, territoryCode)) {
      return {
        ok: false,
        httpStatus: 400,
        message: "La source n'est pas admise pour ce territoire. Rejetez le brouillon.",
      };
    }
    if (territoryType === current.territoryType && territoryCode === current.territoryCode) {
      return { ok: false, httpStatus: 400, message: "C'est déjà son territoire." };
    }
    // The key follows the territory, so that the watch sending the same fact for the corrected
    // territory is told it is known, and the daily cap counts the draft where it now sits.
    const dedupeKey = veilleDedupeKey({
      territoryType,
      territoryCode,
      sourceUrl: current.sourceUrl,
      evenement: { type: current.type },
    });
    const doublon = await db.territoireEvenement.findUnique({
      where: { dedupeKey },
      select: { id: true },
    });
    if (doublon) {
      return {
        ok: false,
        httpStatus: 409,
        message: "Ce fait est déjà connu pour ce territoire. Rejetez ce brouillon comme doublon.",
      };
    }
    const payload = typeof current.payload === "object" ? current.payload : {};
    data = {
      territoryType,
      territoryCode,
      dedupeKey,
      // The sentence names the council of the territory: it follows the correction.
      payload: { ...payload, conseil: territoryType === "DEP" ? "DEPARTEMENTAL" : "REGIONAL" },
    };
    changes = {
      from: { territoryType: current.territoryType, territoryCode: current.territoryCode },
      to: { territoryType, territoryCode },
    };
  } else if (input.action === "PUBLIER") {
    if (!current.territoryCode || !parseEvenementPayload(current.type, current.payload)) {
      return { ok: false, httpStatus: 409, message: "Contenu illisible : rejetez le brouillon." };
    }
    data = { status: "PUBLISHED" };
    changes = {
      from: "DRAFT",
      to: "PUBLISHED",
      territoryType: current.territoryType,
      territoryCode: current.territoryCode,
      reviewedBy: input.reviewedBy,
    };
  } else {
    data = { status: "REJECTED" };
    changes = { from: "DRAFT", to: "REJECTED", motif: input.motif, detail: input.detail ?? null };
  }

  const result = await db.$transaction(async (tx): Promise<VeilleRelectureResult> => {
    // The territory read above must still be the one published: a correction in between wins.
    const { count } = await tx.territoireEvenement.updateMany({
      where: {
        id,
        status: "DRAFT",
        territoryType: current.territoryType,
        territoryCode: current.territoryCode,
      },
      data,
    });
    if (count === 0) {
      return {
        ok: false,
        httpStatus: 409,
        message: "Le brouillon a changé entre-temps. Rechargez la page.",
      };
    }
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

  // A draft or a rejection is not public: only a publication reaches the page and the feed.
  if (result.ok && input.action === "PUBLIER") {
    const code = current.territoryCode;
    revalidateTags([
      (current.territoryType as Territoire) === "REG"
        ? `territoire:region-${code}`
        : `territoire:${code}`,
    ]);
  }
  return result;
}
