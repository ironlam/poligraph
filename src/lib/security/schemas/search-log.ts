import { z } from "zod/v4";
import { normalizeNameQuery } from "@/lib/search/name-normalize";
import { SEARCH_LOG_CATEGORIES } from "@/config/search-log";

export const searchLogSchema = z.object({
  surface: z.enum(["PALETTE", "PAGE"]),
  // Stored folded, as the index reads it: "Mélenchon" and "melenchon" count as one query.
  query: z
    .string()
    .max(500)
    .transform((value) => normalizeNameQuery(value))
    .pipe(z.string().min(2)),
  resultCount: z.number().int().min(0).max(1000),
  clickedCategory: z.enum(SEARCH_LOG_CATEGORIES).nullable().default(null),
  clickedPosition: z.number().int().min(1).max(1000).nullable().default(null),
});

export type SearchLogInput = z.input<typeof searchLogSchema>;
