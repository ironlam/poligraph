import { describe, it, expect } from "vitest";
import {
  VERDICT_SCALE,
  scaleRuleLabel,
  scaleStepOf,
  scaleStepOfFilter,
} from "@/config/factcheck-scale";
import { VERDICT_GROUP_LABELS, VERDICT_GROUPS } from "@/config/labels";
import type { FactCheckRating } from "@/types";

describe("échelle des verdicts", () => {
  it("range chaque note sur un des cinq crans, Invérifiable hors échelle", () => {
    const expected: Record<FactCheckRating, number | null> = {
      FALSE: 1,
      MOSTLY_FALSE: 2,
      HALF_TRUE: 3,
      MISLEADING: 3,
      OUT_OF_CONTEXT: 3,
      MOSTLY_TRUE: 4,
      TRUE: 5,
      UNVERIFIABLE: null,
    };
    for (const [rating, step] of Object.entries(expected)) {
      expect(scaleStepOf(rating as FactCheckRating)).toBe(step);
    }
  });

  it("place au cran Mitigé exactement le groupe trompeur", () => {
    const mitige = VERDICT_SCALE.find((s) => s.step === 3)!;
    expect(mitige.label).toBe("Mitigé");
    expect([...mitige.ratings].sort()).toEqual([...VERDICT_GROUPS.trompeur].sort());
  });

  it("appelle le groupe trompeur « Mitigé » partout", () => {
    expect(VERDICT_GROUP_LABELS.trompeur).toBe("Mitigé");
  });

  it("retrouve le cran d'une valeur de filtre", () => {
    expect(scaleStepOfFilter("trompeur")).toBe(3);
    expect(scaleStepOfFilter("FALSE")).toBe(1);
    expect(scaleStepOfFilter("faux")).toBeNull();
    expect(scaleStepOfFilter(undefined)).toBeNull();
  });

  it("donne à la règle un nom accessible complet", () => {
    expect(scaleRuleLabel("MOSTLY_FALSE")).toBe(
      "Sur l'échelle des verdicts, deuxième position sur cinq, de faux à vrai : plutôt faux"
    );
    expect(scaleRuleLabel("UNVERIFIABLE")).toBe("Hors de l'échelle des verdicts : invérifiable");
  });
});
