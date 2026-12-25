/**
 * The editorial actions of the moderation admin, by sub-domain.
 *
 * This file only gathers them, so that components and tests keep a single import. It carries no
 * `"use server"` directive: a re-export from such a file is not a server action. Each file under
 * `_actions/` is the `"use server"` module, and builds every export with `adminAction`.
 */
export * from "./_actions/assessments";
export * from "./_actions/batches";
export * from "./_actions/budget-effects";
export * from "./_actions/context";
export * from "./_actions/links";
export * from "./_actions/position-links";
export * from "./_actions/reader-guides";
export * from "./_actions/revisions";
export * from "./_actions/subtopics";
export type { ActionResult } from "./_actions/shared";
