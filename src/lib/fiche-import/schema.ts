import { z } from "zod";
import { createPoliticianSchema } from "@/lib/security/schemas/politician";
import { createLocalMandateSchema } from "@/lib/security/schemas/mandate";
import { eventDraftSchema } from "@/lib/security/schemas/affair-event";
import {
  createAffairFields,
  sourceInputSchema,
  withSentenceRefines,
} from "@/lib/validations/affairs";

/**
 * Format of a fiche import: one person (new or existing), their local mandates, their affairs,
 * each affair with its sources and its procedural steps. Every piece reuses the schema of the
 * admin form that writes it, so a JSON import cannot accept what the form refuses.
 */
export const FICHE_IMPORT_FORMAT = "poligraph-fiche/1";

/** Bounds of one import: one person typed by hand, never a bulk load (measured 2026-12-29). */
export const FICHE_IMPORT_LIMITS = {
  /** Characters of the pasted JSON. The Aidenbaum fiche is about 6,000. */
  textLength: 200_000,
  mandates: 30,
  affairs: 10,
  sourcesPerAffair: 20,
  eventsPerAffair: 40,
} as const;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A calendar day that exists: "2020-02-30" is refused, not rolled over to March. */
const day = z
  .string()
  .trim()
  .regex(DAY, "Date attendue : AAAA-MM-JJ")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, "Cette date n'existe pas");

/**
 * A party is named by its short name or its slug, never created: a party the base does not know
 * is an error to fix in Partis first. Party history is only written on a new profile, the
 * profile page manages successions and overlaps on an existing one.
 */
const partySchema = z
  .object({
    ref: z.string().trim().min(1).max(120),
    startDate: day.nullable().optional(),
    endDate: day.nullable().optional(),
  })
  .strict();

const newPoliticianSchema = createPoliticianSchema
  .omit({ acknowledgedHomonymIds: true })
  .extend({ party: partySchema.optional() })
  .strict();

/** An existing profile, by its poligraphId (PG-000123) or its slug. */
const existingPoliticianSchema = z.object({ existing: z.string().trim().min(1).max(120) }).strict();

/** A step of the chronology. The import asks for its source now, not at publication. */
const importEventSchema = eventDraftSchema.refine((event) => event.sourceUrl !== null, {
  message: "Chaque étape de la chronologie porte sa source (sourceUrl)",
  path: ["sourceUrl"],
});

/**
 * A mandate of the form, plus the reason an existing one is corrected: the admin asks for one on
 * every correction, the import too. Ignored when the mandate is new.
 */
export const importMandateSchema = createLocalMandateSchema.and(
  z.object({ correctionReason: z.string().trim().min(10).max(500).optional() })
);

export const importAffairSchema = withSentenceRefines(
  createAffairFields.omit({ politicianId: true, publicationStatus: true }).extend({
    /** An affair already on the profile, by its poligraphId (AF-000123) or its slug. */
    existing: z.string().trim().min(1).max(160).optional(),
    factsDate: day.optional(),
    startDate: day.optional(),
    verdictDate: day.optional(),
    // A real calendar day: "2025-02-30" would otherwise be stored as 2 March.
    sources: z
      .array(sourceInputSchema.extend({ publishedAt: day }))
      .min(1, "Au moins une source est requise")
      .max(FICHE_IMPORT_LIMITS.sourcesPerAffair),
    events: z.array(importEventSchema).max(FICHE_IMPORT_LIMITS.eventsPerAffair).default([]),
  })
);

export const ficheImportSchema = z
  .object({
    format: z.literal(FICHE_IMPORT_FORMAT, {
      error: `Le champ "format" doit valoir "${FICHE_IMPORT_FORMAT}"`,
    }),
    politician: z.union([existingPoliticianSchema, newPoliticianSchema], {
      error:
        'Le champ "politician" attend soit { "existing": "PG-000123" }, soit une identité (firstName, lastName...)',
    }),
    mandates: z.array(importMandateSchema).max(FICHE_IMPORT_LIMITS.mandates).default([]),
    affairs: z.array(importAffairSchema).max(FICHE_IMPORT_LIMITS.affairs).default([]),
  })
  .strict();

export type FicheImport = z.output<typeof ficheImportSchema>;
export type FicheImportAffair = FicheImport["affairs"][number];
export type FicheImportNewPolitician = z.output<typeof newPoliticianSchema>;

export function isExistingPolitician(
  politician: FicheImport["politician"]
): politician is { existing: string } {
  return "existing" in politician;
}

const LIST_LABELS: Record<string, string> = {
  mandates: "mandat",
  affairs: "affaire",
  sources: "source",
  events: "étape",
};

/** "affairs.0.events.2.date" becomes "affaire 1 › étape 3 › date": counted from 1, as read. */
export function formatImportPath(path: readonly PropertyKey[]): string {
  const parts: string[] = [];
  for (let i = 0; i < path.length; i++) {
    const key = String(path[i]);
    const next = path[i + 1];
    const label = LIST_LABELS[key];
    if (label && typeof next === "number") {
      parts.push(`${label} ${next + 1}`);
      i++;
    } else {
      parts.push(key);
    }
  }
  return parts.length > 0 ? parts.join(" › ") : "racine";
}

/** Zod issues as lines an editor can act on: where, then what. */
export function formatImportIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => `${formatImportPath(issue.path)} : ${issue.message}`);
}
