import { describe, expect, it } from "vitest";
import { plmParentOf, prepareFicheImport } from "../prepare";
import { FICHE_IMPORT_LIMITS } from "../schema";

const mandate = (communeId: string, type = "MAIRE") => ({
  type,
  title: "Maire du 3e arrondissement de Paris",
  institution: "Mairie du 3e arrondissement",
  communeId,
  startDate: "1995-07-03",
  endDate: "2020-07-11",
  isCurrent: false,
  sourceUrl: "https://www.liberation.fr/article",
});

function prepare(value: unknown) {
  const result = prepareFicheImport(JSON.stringify(value));
  if (!result.ok) throw new Error(result.errors.join(" "));
  return result as { value: { mandates: Array<Record<string, unknown>> }; notices: string[] };
}

describe("plmParentOf", () => {
  it.each([
    ["75103", "75056"],
    ["75120", "75056"],
    ["13208", "13055"],
    ["69381", "69123"],
  ])("rattache %s à %s", (code, parent) => {
    expect(plmParentOf(code)?.parent).toBe(parent);
  });

  it.each(["75056", "75121", "13217", "69380", "2A004"])("ignore %s", (code) => {
    expect(plmParentOf(code)).toBeNull();
  });
});

describe("prepareFicheImport", () => {
  it("refuse un texte qui n'est pas du JSON", () => {
    const result = prepareFicheImport("{ format: ");
    expect(result.ok).toBe(false);
  });

  it("refuse un texte trop long avant de le lire", () => {
    const result = prepareFicheImport(" ".repeat(FICHE_IMPORT_LIMITS.textLength + 1));
    expect(result.ok).toBe(false);
  });

  it("remplace un arrondissement par la commune et un MAIRE par un MAIRE_ARRONDISSEMENT (cas Aidenbaum)", () => {
    const { value, notices } = prepare({ mandates: [mandate("75103")] });
    expect(value.mandates[0]).toMatchObject({ communeId: "75056", type: "MAIRE_ARRONDISSEMENT" });
    expect(notices).toHaveLength(2);
    expect(notices[0]).toContain("75103");
  });

  it("garde le type d'un conseiller et signale seulement le code", () => {
    const { value, notices } = prepare({ mandates: [mandate("75103", "CONSEILLER_MUNICIPAL")] });
    expect(value.mandates[0]).toMatchObject({ communeId: "75056", type: "CONSEILLER_MUNICIPAL" });
    expect(notices).toHaveLength(1);
  });

  it("ne touche à rien hors Paris, Lyon et Marseille", () => {
    const { value, notices } = prepare({ mandates: [mandate("33063")] });
    expect(value.mandates[0]).toMatchObject({ communeId: "33063", type: "MAIRE" });
    expect(notices).toEqual([]);
  });
});
