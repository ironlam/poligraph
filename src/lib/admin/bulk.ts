import { z } from "zod";

/**
 * Grouped moderation in the admin: one request validates or rejects several rows at once.
 *
 * A batch above BULK_MAX is refused whole, never truncated: the screen asks for a smaller
 * selection. The bound keeps one request (one transaction, one audit batch, one cache purge)
 * small enough to stay well inside a serverless function's time budget.
 *
 * Which queues accept a batch is an editorial choice, not a technical one. A changelog entry, a
 * third-party fact-check whose verdict is already filled in, or an unpublished social post may be
 * moderated in bulk. An affair, a politician-affair link, a candidate measure or a citizen
 * report engages the site editorially and stays reviewed one by one.
 */
export const BULK_MAX = 100;

export const bulkIdsSchema = z
  .array(z.string().trim().min(1, "Identifiant vide").max(64, "Identifiant invalide"))
  .min(1, "Sélection vide")
  .max(BULK_MAX, `Au plus ${BULK_MAX} éléments par lot`)
  .refine((ids) => new Set(ids).size === ids.length, "Sélection en double");

/** "3 entrées publiées", "1 entrée publiée": French agreement for the batch messages. */
export function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count > 1 ? plural : singular}`;
}

/** What a batch action returns to its screen: a refusal is a message, never a thrown error. */
export type BulkActionResult = { ok: boolean; message: string };

/** `onInvalid` of a batch action: the schema's messages, shown as they are. */
export function bulkInvalid(error: z.ZodError): BulkActionResult {
  return {
    ok: false,
    message: error.issues.map((issue) => issue.message).join(" · ") || "Requête invalide",
  };
}
