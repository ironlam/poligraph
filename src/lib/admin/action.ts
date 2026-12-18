import type { z } from "zod";
import { isAuthenticated } from "@/lib/auth";

/**
 * Wrapper for admin server actions, the counterpart of `withAdminAuth` for API routes.
 *
 * A server action is a network endpoint: the page guard does not protect it, and its arguments
 * are whatever the caller sent, whatever the TypeScript signature says. The wrapper therefore
 * checks the session first, then validates the arguments against a zod schema, and only then
 * runs the handler with the parsed value.
 *
 * - No session: throws. It is not information to display.
 * - Invalid input: throws `Requête invalide`, unless `onInvalid` returns the result the screen
 *   expects (most admin actions return their business errors instead of throwing them).
 *
 * `adminAction` takes its argument as `unknown`: that is what arrives over the network, and a
 * typed parameter would only suggest a guarantee the caller cannot give.
 *
 * In a `"use server"` file under `src/app/admin`, ESLint refuses an export that is not built
 * with one of these two functions.
 */
export interface AdminActionOptions<Result> {
  /** Result returned for an input the schema rejects. May throw a domain error instead. */
  onInvalid?: (error: z.ZodError) => Result | Promise<Result>;
}

const UNAUTHORIZED = "Non autorisé";
const INVALID_INPUT = "Requête invalide";

async function guard<Schema extends z.ZodType, Result>(
  schema: Schema,
  input: unknown,
  run: (data: z.output<Schema>) => Promise<Result>,
  options: AdminActionOptions<Result> | undefined
): Promise<Result> {
  if (!(await isAuthenticated())) throw new Error(UNAUTHORIZED);

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    if (options?.onInvalid) return options.onInvalid(parsed.error);
    throw new Error(INVALID_INPUT);
  }
  return run(parsed.data);
}

/** An action that takes one argument, usually an object. */
export function adminAction<Schema extends z.ZodType, Result>(
  schema: Schema,
  handler: (input: z.output<Schema>) => Promise<Result>,
  options?: AdminActionOptions<Result>
): (input: unknown) => Promise<Result> {
  return async (input) => guard(schema, input, handler, options);
}

/** An action that takes positional arguments, validated together as a tuple. */
export function adminActionArgs<Schema extends z.ZodTuple, Result>(
  schema: Schema,
  handler: (...args: z.output<Schema>) => Promise<Result>,
  options?: AdminActionOptions<Result>
): (...args: unknown[]) => Promise<Result> {
  return async (...args) => guard(schema, args, (data) => handler(...data), options);
}
