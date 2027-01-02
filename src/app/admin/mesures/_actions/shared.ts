import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import {
  MeasureConcurrencyError,
  MeasureStaleSelectionError,
  MeasureValidationError,
} from "@/lib/measures/errors";

/**
 * What the editorial actions of the moderation admin share.
 *
 * Every action calls a lot 1 transition and adds nothing to it: `transitions.ts` stays the only
 * writer of the pointers and of the three withdrawal fields.
 *
 * This file is not a `"use server"` module, so it may export constants and plain functions. The
 * action files next to it may only export what `adminAction` builds, and types.
 */

/**
 * Business errors are RETURNED, not thrown: a reviewer needs the reason on screen, not an error
 * page. An authentication failure is thrown, because it is not information to display.
 */
export type ActionResult =
  | { ok: true; measureId?: string }
  | { ok: false; message: string; stale?: boolean };

/**
 * The admin auth of this project is a single signed cookie with no per-user identity (see
 * `src/lib/auth.ts`), so every action attributes its review to a constant actor. Same convention as
 * `src/app/admin/policy-titles/actions.ts`. Inventing a reviewer name in a form would produce an
 * unverifiable attribution, which is worse than no attribution.
 */
export const ACTOR = "admin";

/** The pair most actions target: a measure, for the pages to refresh, and one of its revisions. */
export const revisionTargetSchema = z
  .object({ measureId: z.string().min(1), revisionId: z.string().min(1) })
  .strict();

export async function getAuditRequestMetadata(): Promise<{
  ipAddress: string;
  userAgent: string;
}> {
  const requestHeaders = await headers();
  const forwarded = requestHeaders.get("x-forwarded-for");
  return {
    ipAddress: forwarded?.split(",")[0]?.trim() || requestHeaders.get("x-real-ip") || "unknown",
    userAgent: requestHeaders.get("user-agent") || "unknown",
  };
}

export function revalidate(measureId: string): void {
  revalidatePath("/admin/mesures");
  revalidatePath(`/admin/mesures/${measureId}`);
}

export function parseDate(value: string, label: string): Date {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new MeasureValidationError(`${label} n'est pas une date valide`);
  }
  return parsed;
}

/**
 * Turns a domain error into something the reviewer can act on, and rethrows anything else: an
 * unexpected error is not ours to render as a business message.
 */
export function toFailure(error: unknown): ActionResult {
  if (error instanceof MeasureConcurrencyError) {
    return {
      ok: false,
      stale: true,
      message:
        "La mesure a changé depuis l'affichage de cette page. Recharger, puis vérifier ce qui " +
        "a déjà été fait avant d'agir.",
    };
  }
  if (error instanceof MeasureStaleSelectionError) {
    return { ok: false, stale: true, message: error.message };
  }
  if (error instanceof MeasureValidationError) {
    return { ok: false, message: error.message };
  }
  throw error;
}

/** `onInvalid` for an action that answers with an `ActionResult`: the message shown on screen. */
export function invalid(message: string): { onInvalid: () => ActionResult } {
  return { onInvalid: () => ({ ok: false, message }) };
}
