import { z } from "zod";
import { isValidSentenceSplit } from "@/lib/affairs/sentence-split";
import { VALID_STATUSES, VALID_JURISDICTION_ORDERS } from "@/lib/security/schemas/affair";

// Derived, never re-typed: a hand-copied duplicate had no guard and would drift.
const AFFAIR_STATUSES = VALID_STATUSES;

const AFFAIR_CATEGORIES = [
  "CORRUPTION",
  "CORRUPTION_PASSIVE",
  "TRAFIC_INFLUENCE",
  "PRISE_ILLEGALE_INTERETS",
  "FAVORITISME",
  "DETOURNEMENT_FONDS_PUBLICS",
  "FRAUDE_FISCALE",
  "BLANCHIMENT",
  "ABUS_BIENS_SOCIAUX",
  "ABUS_CONFIANCE",
  "EMPLOI_FICTIF",
  "FINANCEMENT_ILLEGAL_CAMPAGNE",
  "FINANCEMENT_ILLEGAL_PARTI",
  "HARCELEMENT_MORAL",
  "HARCELEMENT_SEXUEL",
  "AGRESSION_SEXUELLE",
  "VIOLENCE",
  "MENACE",
  "DIFFAMATION",
  "INJURE",
  "INCITATION_HAINE",
  "FAUX_ET_USAGE_FAUX",
  "RECEL",
  "CONFLIT_INTERETS",
  "AUTRE",
] as const;

const INVOLVEMENTS = ["DIRECT", "INDIRECT", "MENTIONED_ONLY", "VICTIM", "PLAINTIFF"] as const;

const PUBLICATION_STATUSES = ["DRAFT", "PUBLISHED", "REJECTED", "ARCHIVED", "EXCLUDED"] as const;

const SOURCE_TYPES = [
  "WIKIDATA",
  "JUDILIBRE",
  "LEGIFRANCE",
  "PRESSE",
  "WIKIPEDIA",
  "MANUAL",
] as const;

// ─── Shared sub-schemas ────────────────────────────────────────────────

export const sourceInputSchema = z.object({
  id: z.string().optional(),
  url: z.string().url(),
  title: z.string().min(1),
  publisher: z.string().min(1),
  publishedAt: z.string().min(1),
  excerpt: z.string().optional(),
  sourceType: z.enum(SOURCE_TYPES).optional(),
});

// ─── Affair creation ───────────────────────────────────────────────────

export const createAffairFields = z.object({
  politicianId: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  status: z.enum(AFFAIR_STATUSES),
  category: z.enum(AFFAIR_CATEGORIES),
  // Ordre de juridiction. Absent, la base applique PENAL : c'est le cas de la
  // quasi-totalité des affaires, et l'omettre ne peut donc pas faire entrer par
  // erreur une procédure pénale dans un autre ordre.
  jurisdictionOrder: z.enum(VALID_JURISDICTION_ORDERS).optional(),
  involvement: z.enum(INVOLVEMENTS).optional(),
  // Real subject of the procedure when it is not the tracked person, and the
  // sourced nature of the link. involvementNote is required to publish any
  // non-DIRECT involvement (publish-guard); length follows the editorial cap (<= 280).
  subjectLabel: z.string().max(200).optional(),
  subjectKind: z.enum(["PERSON", "ORGANISATION", "UNKNOWN"]).optional(),
  subjectNote: z.string().max(500).optional(),
  involvementNote: z.string().max(280).optional(),
  isRelatedToMandate: z.boolean().optional(),
  publicationStatus: z.enum(PUBLICATION_STATUSES).optional(),
  factsDate: z.string().optional(),
  startDate: z.string().optional(),
  verdictDate: z.string().optional(),
  sentence: z.string().optional(),
  appeal: z.boolean().optional(),
  // Detailed sentence
  prisonMonths: z.number().int().nonnegative().optional(),
  prisonFirmMonths: z.number().int().nonnegative().nullable().optional(),
  fineAmount: z.number().nonnegative().optional(),
  ineligibilityMonths: z.number().int().nonnegative().optional(),
  ineligibilityFirmMonths: z.number().int().nonnegative().nullable().optional(),
  communityService: z.number().int().nonnegative().optional(),
  otherSentence: z.string().optional(),
  // Jurisdiction
  court: z.string().optional(),
  chamber: z.string().optional(),
  caseNumber: z.string().optional(),
  // Judicial identifiers
  ecli: z.string().optional(),
  pourvoiNumber: z.string().optional(),
  caseNumbers: z.array(z.string()).optional(),
  // Cross-reference
  // Sources (at least one required)
  sources: z.array(sourceInputSchema).min(1, "Au moins une source est requise"),
});

/**
 * This is the only write path with no month ceiling, so it is the only one where the
 * perpetuity sentinel (9999) can be entered, and therefore the only one where the
 * "a life term carries no firm part" invariant can actually fire (#576).
 */
type SentenceFields = {
  prisonMonths?: number;
  prisonFirmMonths?: number | null;
  ineligibilityMonths?: number;
  ineligibilityFirmMonths?: number | null;
};

export function withSentenceRefines<T extends z.ZodType<SentenceFields>>(fields: T) {
  return fields
    .refine(
      (data) => isValidSentenceSplit(data.prisonMonths ?? null, data.prisonFirmMonths ?? null),
      {
        message: "La part ferme est incompatible avec le total de la peine",
        path: ["prisonFirmMonths"],
      }
    )
    .refine(
      (data) =>
        isValidSentenceSplit(
          data.ineligibilityMonths ?? null,
          data.ineligibilityFirmMonths ?? null
        ),
      {
        message: "La part ferme est incompatible avec le total de l'inéligibilité",
        path: ["ineligibilityFirmMonths"],
      }
    );
}

export const createAffairSchema = withSentenceRefines(createAffairFields);

// ─── Affair update (create shape + party at the time of the facts) ──────

/**
 * `partyAtTimeId`: absent keeps the stored value, `null` removes it, an id sets it.
 * Any change needs a sourced justification, which the route enforces against the
 * stored value and writes to the audit log (#1626).
 */
export const updateAffairSchema = withSentenceRefines(
  createAffairFields.extend({
    partyAtTimeId: z.string().min(1).nullable().optional(),
    partyAtTimeJustification: z.string().trim().max(500).optional(),
    /** Value the form loaded: a change is refused if the stored value has moved since. */
    partyAtTimeExpectedId: z.string().min(1).nullable().optional(),
    /**
     * Explicit opt-in to rebuild the slug from the title. The title names the affair for the
     * long term, so its URL stays stable unless an editor asks otherwise.
     */
    regenerateSlug: z.boolean().default(false),
  })
);

// ─── Enrich affair via web search ────────────────────────────────

export const enrichAffairSchema = z.object({
  affairId: z.string().min(1),
});
