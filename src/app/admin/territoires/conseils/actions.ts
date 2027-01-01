"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CONSEIL_MOTIFS_REJET, type ConseilMotifRejet } from "@/config/conseil-municipal";
import { adminAction } from "@/lib/admin/action";
import { actionRequestMeta } from "@/lib/admin/request-meta";
import { traiterSignalementConseil } from "@/services/territoires/conseil-signalements";

export type ConseilActionResult = { ok: true } | { ok: false; message: string };

const MESSAGES = {
  INTROUVABLE: "Signalement introuvable.",
  DEJA_TRAITE: "Ce signalement a déjà été traité.",
  ILLISIBLE: "Contenu illisible : rejetez ce signalement.",
  CONCURRENT: "Le signalement a changé entre-temps. Rechargez la page.",
} as const;

const motifs = Object.keys(CONSEIL_MOTIFS_REJET) as [ConseilMotifRejet, ...ConseilMotifRejet[]];

const schema = z.discriminatedUnion("action", [
  z.strictObject({
    id: z.string().min(1).max(40),
    action: z.literal("PUBLIER"),
    reviewedBy: z.string().trim().min(1, "Indiquez votre nom").max(100),
  }),
  z.strictObject({
    id: z.string().min(1).max(40),
    action: z.literal("REJETER"),
    motif: z.enum(motifs),
    detail: z.string().trim().max(500).optional(),
  }),
]);

export const traiterSignalementConseilAction = adminAction(
  schema,
  async ({ id, ...input }): Promise<ConseilActionResult> => {
    const result = await traiterSignalementConseil(id, input, await actionRequestMeta());
    revalidatePath("/admin/territoires/conseils");
    return result.ok ? { ok: true } : { ok: false, message: MESSAGES[result.message] };
  },
  {
    onInvalid: (error): ConseilActionResult => ({
      ok: false,
      message: error.issues.map((i) => i.message).join(" · ") || "Requête invalide.",
    }),
  }
);
