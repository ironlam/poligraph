import { z } from "zod/v4";

// Dossier commun (#1479, lot 2).

const id = z.string().min(1).max(64);
const title = z.string().trim().min(3).max(200);
const summary = z.string().trim().max(5000).nullable();

export const createAffairCaseSchema = z.object({
  title,
  summary: summary.optional(),
  affairIds: z.array(id).max(50).optional(),
});

export const updateAffairCaseSchema = z
  .object({ title: title.optional(), summary: summary.optional() })
  .refine((b) => b.title !== undefined || b.summary !== undefined, {
    message: "Rien à modifier",
  });

export const affairCaseMembershipSchema = z.object({
  operation: z.enum(["ADD", "REMOVE"]),
  affairId: id,
});

export const groupAffairsSchema = z.object({
  affairIds: z.array(id).min(2).max(50),
  caseId: id.optional(),
  title: title.optional(),
});

export type CreateAffairCaseBody = z.infer<typeof createAffairCaseSchema>;
export type UpdateAffairCaseBody = z.infer<typeof updateAffairCaseSchema>;
export type AffairCaseMembershipBody = z.infer<typeof affairCaseMembershipSchema>;
export type GroupAffairsBody = z.infer<typeof groupAffairsSchema>;
