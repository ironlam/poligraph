import { z } from "zod/v4";

// Les décisions historiques peuvent porter un identifiant manuel, pas un CUID.
// La route vérifie toujours leur existence et leur état de revue en base.
export const affairMatchingDecisionIdSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/);
