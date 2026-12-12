import { z } from "zod";

export const affairReplyDraftSchema = z.object({
  author: z.string().trim().min(1).max(200),
  text: z
    .string()
    .max(32000)
    .refine((value) => value.trim().length > 0),
  receivedAt: z.iso.datetime().nullable(),
});

export const affairReplyUpdateSchema = affairReplyDraftSchema.extend({
  replyId: z.string().min(1),
  version: z.number().int().nonnegative(),
  action: z.enum(["save", "publish"]),
});

export type AffairReplyDraft = z.infer<typeof affairReplyDraftSchema>;
export type AffairReplyUpdate = z.infer<typeof affairReplyUpdateSchema>;
