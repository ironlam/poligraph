import { describe, expect, it } from "vitest";
import { ficheImportSchema, formatImportIssues, formatImportPath } from "../schema";
import { FICHE_IMPORT_TEMPLATE } from "../template";

const clone = <T>(value: T): T => structuredClone(value) as T;

describe("ficheImportSchema", () => {
  it("accepte le modèle affiché dans l'admin", () => {
    const result = ficheImportSchema.safeParse(clone(FICHE_IMPORT_TEMPLATE));
    expect(result.success).toBe(true);
  });

  it("accepte une fiche existante désignée par son poligraphId, sans mandat", () => {
    const input = { ...clone(FICHE_IMPORT_TEMPLATE), politician: { existing: "PG-000123" } };
    expect(ficheImportSchema.safeParse({ ...input, mandates: [] }).success).toBe(true);
  });

  it("exige une source sur chaque étape de la chronologie", () => {
    const input = clone(FICHE_IMPORT_TEMPLATE) as unknown as {
      affairs: Array<{ events: Array<Record<string, unknown>> }>;
    };
    delete input.affairs[0]!.events[0]!.sourceUrl;
    const result = ficheImportSchema.safeParse(input);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(formatImportIssues(result.error).join("\n")).toContain(
        "affaire 1 › étape 1 › sourceUrl"
      );
    }
  });

  it("refuse une clé inconnue au premier niveau plutôt que de l'ignorer", () => {
    const result = ficheImportSchema.safeParse({ ...clone(FICHE_IMPORT_TEMPLATE), mandats: [] });
    expect(result.success).toBe(false);
  });

  it("refuse une date d'affaire qui n'existe pas", () => {
    const input = clone(FICHE_IMPORT_TEMPLATE) as unknown as {
      affairs: Array<Record<string, unknown>>;
    };
    input.affairs[0]!.factsDate = "2020-02-30";
    expect(ficheImportSchema.safeParse(input).success).toBe(false);
  });

  it.each(["2025-02-30", "2025-13-01", "18/02/2025"])(
    "refuse une date de publication de source invalide (%s) au lieu de la décaler",
    (publishedAt) => {
      const input = clone(FICHE_IMPORT_TEMPLATE) as unknown as {
        affairs: Array<{ sources: Array<Record<string, unknown>> }>;
      };
      input.affairs[0]!.sources[0]!.publishedAt = publishedAt;
      expect(ficheImportSchema.safeParse(input).success).toBe(false);
    }
  );

  it("garde les règles du formulaire de mandat (source obligatoire)", () => {
    const input = clone(FICHE_IMPORT_TEMPLATE) as unknown as {
      mandates: Array<Record<string, unknown>>;
    };
    delete input.mandates[0]!.sourceUrl;
    expect(ficheImportSchema.safeParse(input).success).toBe(false);
  });

  it("refuse un mauvais format", () => {
    const result = ficheImportSchema.safeParse({ ...clone(FICHE_IMPORT_TEMPLATE), format: "v0" });
    expect(result.success).toBe(false);
  });
});

describe("formatImportPath", () => {
  it("compte les listes à partir de 1", () => {
    expect(formatImportPath(["affairs", 0, "events", 2, "date"])).toBe(
      "affaire 1 › étape 3 › date"
    );
    expect(formatImportPath([])).toBe("racine");
  });
});
