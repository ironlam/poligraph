import { safeJsonParse } from "@/lib/api/safe-json";
import { FICHE_IMPORT_LIMITS } from "./schema";

/**
 * Paris, Lyon and Marseille (loi PLM): the base knows the commune, never its arrondissements
 * (src/services/sync/rne-arrondissements.ts explains why). An arrondissement mandate is filed on
 * the parent commune, its arrondissement written in the title.
 */
const PLM_ARRONDISSEMENTS: ReadonlyArray<{
  city: string;
  parent: string;
  from: number;
  to: number;
}> = [
  { city: "Paris", parent: "75056", from: 75101, to: 75120 },
  { city: "Marseille", parent: "13055", from: 13201, to: 13216 },
  { city: "Lyon", parent: "69123", from: 69381, to: 69389 },
];

export const PLM_PARENT_COMMUNES: ReadonlySet<string> = new Set(
  PLM_ARRONDISSEMENTS.map((entry) => entry.parent)
);

export function plmParentOf(code: string): { city: string; parent: string } | null {
  if (!/^\d{5}$/.test(code)) return null;
  const n = Number(code);
  const entry = PLM_ARRONDISSEMENTS.find((e) => n >= e.from && n <= e.to);
  return entry ? { city: entry.city, parent: entry.parent } : null;
}

export type PreparedImport =
  | { ok: true; value: unknown; notices: string[] }
  | { ok: false; errors: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Reads the pasted text and applies the corrections an editor would otherwise be refused for,
 * each one reported as a notice so nothing changes silently:
 * - an arrondissement code of Paris, Lyon or Marseille becomes the parent commune;
 * - a "MAIRE" filed on an arrondissement becomes "MAIRE_ARRONDISSEMENT", since a MAIRE of the
 *   parent commune reads as a (former) mayor of the whole city on its territory page.
 */
export function prepareFicheImport(text: string): PreparedImport {
  if (text.length > FICHE_IMPORT_LIMITS.textLength) {
    return {
      ok: false,
      errors: [
        `Le JSON dépasse ${FICHE_IMPORT_LIMITS.textLength} caractères : une fiche à la fois.`,
      ],
    };
  }
  const parsed = safeJsonParse(text);
  if (!parsed.success) {
    return {
      ok: false,
      errors: ["Le texte n'est pas un JSON valide (virgule en trop, guillemet manquant ?)."],
    };
  }

  const notices: string[] = [];
  const value = parsed.data;
  if (isRecord(value) && Array.isArray(value.mandates)) {
    value.mandates = value.mandates.map((mandate, index) => {
      if (!isRecord(mandate) || typeof mandate.communeId !== "string") return mandate;
      const code = mandate.communeId.trim();
      const plm = plmParentOf(code);
      if (!plm) return mandate;
      const next: Record<string, unknown> = { ...mandate, communeId: plm.parent };
      notices.push(
        `mandat ${index + 1} : ${code} est un arrondissement de ${plm.city}. La base ne connaît que la commune, le code devient ${plm.parent}. Gardez l'arrondissement dans l'intitulé.`
      );
      if (mandate.type === "MAIRE") {
        next.type = "MAIRE_ARRONDISSEMENT";
        notices.push(
          `mandat ${index + 1} : type MAIRE remplacé par MAIRE_ARRONDISSEMENT, sinon la personne apparaîtrait comme maire de ${plm.city}.`
        );
      }
      return next;
    });
  }
  return { ok: true, value, notices };
}
