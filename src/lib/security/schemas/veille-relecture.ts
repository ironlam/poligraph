import { z } from "zod";

/** Why a draft of the watch was turned down. A closed list, so the pilot can count them. */
export const VEILLE_MOTIFS_REJET = {
  FAIT_ABSENT: "Fait absent de la source",
  MAUVAIS_TYPE: "Type d'événement erroné",
  DATE_ERRONEE: "Date erronée",
  DOUBLON: "Doublon",
  HORS_PERIMETRE: "Hors périmètre",
  AUTRE: "Autre",
} as const;

export type VeilleMotifRejet = keyof typeof VEILLE_MOTIFS_REJET;

/**
 * What a person does with a draft left by the territorial watch: correct its territory, publish
 * it, or reject it. Publishing names the reviewer; rejecting gives a reason kept in the audit
 * trail. The watch only covers departments and regions.
 */
export const veilleRelectureSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("RATTACHER"),
    territoryType: z.enum(["DEP", "REG"]),
    territoryCode: z.string().regex(/^[0-9AB]{2,3}$/),
  }),
  z.strictObject({ action: z.literal("PUBLIER"), reviewedBy: z.string().trim().min(1).max(100) }),
  z.strictObject({
    action: z.literal("REJETER"),
    motif: z.enum(Object.keys(VEILLE_MOTIFS_REJET) as [VeilleMotifRejet, ...VeilleMotifRejet[]]),
    detail: z.string().trim().max(500).optional(),
  }),
]);

export type VeilleRelectureInput = z.infer<typeof veilleRelectureSchema>;
