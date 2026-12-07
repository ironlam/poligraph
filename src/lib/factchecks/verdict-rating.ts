import type { FactCheckRating } from "@/generated/prisma";

/**
 * Map a textual rating from fact-check sources to a normalized FactCheckRating.
 *
 * Sources use various formats: "Faux", "False", "Mostly False", "Plutôt vrai", etc.
 * This function handles French and English ratings.
 */
export function mapTextualRating(text: string): FactCheckRating {
  const lower = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

  // FALSE
  if (
    lower === "faux" ||
    lower === "false" ||
    lower === "fake" ||
    lower === "infonde" ||
    lower === "inexact" ||
    lower === "non" ||
    lower === "totalement faux"
  ) {
    return "FALSE";
  }

  // MOSTLY_FALSE
  if (
    lower.includes("plutot faux") ||
    lower.includes("mostly false") ||
    lower.includes("en grande partie faux") ||
    lower.includes("largely false") ||
    lower === "exagere"
  ) {
    return "MOSTLY_FALSE";
  }

  // MISLEADING
  if (
    lower.includes("trompeur") ||
    lower.includes("misleading") ||
    lower.includes("manipule") ||
    lower.includes("detourne") ||
    lower.includes("deformé")
  ) {
    return "MISLEADING";
  }

  // OUT_OF_CONTEXT
  if (
    lower.includes("hors contexte") ||
    lower.includes("out of context") ||
    lower.includes("sorti de son contexte") ||
    lower.includes("contexte manquant")
  ) {
    return "OUT_OF_CONTEXT";
  }

  // HALF_TRUE
  if (
    lower.includes("partiellement vrai") ||
    lower.includes("half true") ||
    lower.includes("en partie vrai") ||
    lower.includes("partially true") ||
    lower.includes("mixture") ||
    lower.includes("a nuancer") ||
    lower === "imprecis" ||
    lower.includes("pas tout a fait")
  ) {
    return "HALF_TRUE";
  }

  // MOSTLY_TRUE
  if (
    lower.includes("plutot vrai") ||
    lower.includes("mostly true") ||
    lower.includes("en grande partie vrai") ||
    lower.includes("largely true")
  ) {
    return "MOSTLY_TRUE";
  }

  // TRUE
  if (
    lower === "vrai" ||
    lower === "true" ||
    lower === "correct" ||
    lower === "exact" ||
    lower === "oui" ||
    lower === "confirme"
  ) {
    return "TRUE";
  }

  // UNVERIFIABLE (default fallback)
  return "UNVERIFIABLE";
}
