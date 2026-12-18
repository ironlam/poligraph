"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Chamber, MeasureVoteRelation } from "@/generated/prisma";
import { adminAction } from "@/lib/admin/action";
import { deleteMeasureDossierLink } from "@/lib/measures/dossier-links";
import { MeasureValidationError } from "@/lib/measures/errors";
import { createMeasureVoteLink } from "@/lib/measures/vote-links";
import { ACTOR, invalid, parseDate, revalidate, toFailure, type ActionResult } from "./shared";

/**
 * The input is a discriminated `situation`, so the three cases the reviewer must keep apart are
 * unrepresentable as a mix: "no scrutin found" carries neither a scrutinId nor a relation, an absence is a
 * relation on a chosen scrutin, and a broader-text vote carries no relation at all.
 */
const voteLinkSituationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("NO_VOTE_IDENTIFIED") }),
  z.object({
    kind: z.literal("SAME_OBJECT"),
    scrutinId: z.string(),
    relation: z.enum(MeasureVoteRelation),
    isReference: z.boolean(),
  }),
  z.object({ kind: z.literal("BROADER_TEXT"), scrutinId: z.string() }),
]);

export type VoteLinkSituation = z.input<typeof voteLinkSituationSchema>;

const voteLinkInputSchema = z.object({
  measureId: z.string(),
  applicableRevisionId: z.string(),
  situation: voteLinkSituationSchema,
  rationale: z.string(),
  /** ISO date of the review that produced this link. */
  checkedAt: z.string(),
  institutionScope: z.array(z.enum(Chamber)),
  legislatureScope: z.array(z.string()),
  searchMethod: z.string(),
});

const dossierLinkTargetInputSchema = z.object({ linkId: z.string().min(1) }).strict();

/**
 * The manual attachment of the measure to a scrutin (spec §5.8), the only writer of MeasureVoteLink from
 * the UI. createMeasureVoteLink re-checks every case of the situation in its transaction: the schema here
 * is convenience, the transaction is the law.
 */
export const attachVoteLinkAction = adminAction(
  voteLinkInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      const base = {
        measureId: input.measureId,
        applicableRevisionId: input.applicableRevisionId,
        rationale: input.rationale,
        checkedAt: parseDate(input.checkedAt, "La date de vérification"),
        institutionScope: input.institutionScope,
        legislatureScope: input.legislatureScope,
        searchMethod: input.searchMethod,
        reviewedBy: ACTOR,
      };

      switch (input.situation.kind) {
        case "NO_VOTE_IDENTIFIED":
          await createMeasureVoteLink({
            ...base,
            linkKind: "NO_VOTE_IDENTIFIED",
            scrutinId: null,
            relation: null,
            isReference: false,
          });
          break;
        case "SAME_OBJECT":
          await createMeasureVoteLink({
            ...base,
            linkKind: "SAME_OBJECT",
            scrutinId: input.situation.scrutinId,
            relation: input.situation.relation,
            isReference: input.situation.isReference,
          });
          break;
        case "BROADER_TEXT":
          await createMeasureVoteLink({
            ...base,
            linkKind: "BROADER_TEXT",
            scrutinId: input.situation.scrutinId,
            relation: null,
            isReference: false,
          });
          break;
        default: {
          // Exhaustiveness: a new situation kind must add its branch here, not fall through silently.
          const exhaustive: never = input.situation;
          throw new MeasureValidationError(
            `Situation de rattachement inconnue : ${JSON.stringify(exhaustive)}`
          );
        }
      }

      revalidate(input.measureId);
      return { ok: true, measureId: input.measureId };
    } catch (error) {
      return toFailure(error);
    }
  },
  invalid("Rattachement invalide")
);

export const deleteDossierLinkAction = adminAction(
  dossierLinkTargetInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      await deleteMeasureDossierLink(input.linkId);
      revalidatePath("/admin/mesures/rapprochements");
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  invalid("Rapprochement invalide")
);
