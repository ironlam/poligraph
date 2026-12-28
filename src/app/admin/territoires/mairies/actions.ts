"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/lib/admin/action";
import type { RequestMeta } from "@/lib/security/audit";
import { electionAnnuleeSchema, remplacerMaireSchema } from "@/lib/territoires/mairie-correction";
import {
  enregistrerElectionAnnulee,
  remplacerMaire,
  retirerElectionAnnulee,
} from "@/services/territoires/mairie-corrections";

/** Business errors are returned so the admin reads the reason on screen; auth failures throw. */
export type MairieActionResult = { ok: true; message: string } | { ok: false; message: string };

const INVALID = {
  onInvalid: (error: z.ZodError): MairieActionResult => ({
    ok: false,
    message: error.issues.map((issue) => issue.message).join(" · ") || "Requête invalide.",
  }),
};

async function requestMeta(): Promise<RequestMeta> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  return {
    ip: forwarded?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown",
    userAgent: h.get("user-agent") || "unknown",
  };
}

const PAGE = "/admin/territoires/mairies";

export const remplacerMaireAction = adminAction(
  remplacerMaireSchema,
  async (input): Promise<MairieActionResult> => {
    const result = await remplacerMaire(input, await requestMeta());
    revalidatePath(PAGE);
    switch (result.kind) {
      case "replaced":
        if (result.closed === 0) {
          return { ok: true, message: "Maire enregistré. Aucun maire n'était en place." };
        }
        return {
          ok: true,
          message: `Maire enregistré, ${result.closed} mandat(s) en place clos à cette date.`,
        };
      case "commune-not-found":
        return { ok: false, message: `Aucune commune ne porte le code ${input.communeId}.` };
      case "politician-not-found":
        return {
          ok: false,
          message: `Aucune fiche « ${input.politicianSlug} ». Créez-la d'abord dans Politiques, Nouvelle fiche.`,
        };
      case "duplicate":
        return { ok: false, message: "Cette personne est déjà maire depuis cette date." };
      case "before-current":
        return {
          ok: false,
          message:
            "Le maire en place a pris ses fonctions après cette date : vérifiez la date de l'acte.",
        };
    }
  },
  INVALID
);

export const electionAnnuleeAction = adminAction(
  electionAnnuleeSchema,
  async (input): Promise<MairieActionResult> => {
    const result = await enregistrerElectionAnnulee(input, await requestMeta());
    revalidatePath(PAGE);
    if (result.kind === "commune-not-found") {
      return { ok: false, message: `Aucune commune ne porte le code ${input.communeId}.` };
    }
    if (!result.created) return { ok: true, message: "Annulation mise à jour." };
    return { ok: true, message: "Annulation publiée." };
  },
  INVALID
);

export const retirerElectionAnnuleeAction = adminAction(
  z.object({ id: z.string().min(1).max(64) }).strict(),
  async ({ id }): Promise<MairieActionResult> => {
    const result = await retirerElectionAnnulee(id, await requestMeta());
    revalidatePath(PAGE);
    if (result.kind === "not-found") {
      return { ok: false, message: "Annulation introuvable ou déjà retirée." };
    }
    return { ok: true, message: "Annulation retirée des pages publiques." };
  },
  INVALID
);
