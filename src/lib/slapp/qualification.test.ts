import { describe, expect, it } from "vitest";
import { evaluateQualification, isQualified } from "./qualification";
import type { SlappCriteriaPayload } from "@/config/slapp";

function baseCriteria(): SlappCriteriaPayload {
  return {
    asymmetry: { met: false },
    publicInterest: { met: false },
    disproportion: { met: false },
    outcomeUnfavorable: { met: false },
    externalQualification: { met: false },
    qualificationRule: "3of5",
  };
}

const documented = {
  met: true,
  source: "https://www.the-case.eu/case/abc",
  qualifierName: "CASE Coalition",
};

describe("evaluateQualification", () => {
  it("rejette si aucun critère n'est rempli", () => {
    const result = evaluateQualification(baseCriteria());
    expect(result.qualified).toBe(false);
    expect(result.metCount).toBe(0);
    expect(result.refusal).toBe("external_missing");
  });

  it("rejette 4 critères sur 5 sans qualification par un juge ou un tiers nommé", () => {
    const criteria = baseCriteria();
    criteria.asymmetry.met = true;
    criteria.publicInterest.met = true;
    criteria.disproportion.met = true;
    criteria.outcomeUnfavorable.met = true;
    const result = evaluateQualification(criteria);
    expect(result.qualified).toBe(false);
    expect(result.rule).toBeNull();
    expect(result.metCount).toBe(4);
    expect(result.refusal).toBe("external_missing");
  });

  it("qualifie avec la seule qualification externe documentée", () => {
    const criteria = baseCriteria();
    criteria.externalQualification = { ...documented };
    const result = evaluateQualification(criteria);
    expect(result.qualified).toBe(true);
    expect(result.rule).toBe("criterion5_only");
    expect(result.metCount).toBe(1);
    expect(result.refusal).toBeNull();
  });

  it("note 3of5 quand la qualification externe s'ajoute à deux autres critères", () => {
    const criteria = baseCriteria();
    criteria.asymmetry.met = true;
    criteria.publicInterest.met = true;
    criteria.externalQualification = { ...documented };
    const result = evaluateQualification(criteria);
    expect(result.qualified).toBe(true);
    expect(result.rule).toBe("3of5");
    expect(result.metCount).toBe(3);
  });

  it("garde la qualification externe quand un seul autre critère est rempli", () => {
    const criteria = baseCriteria();
    criteria.asymmetry.met = true;
    criteria.externalQualification = { ...documented };
    const result = evaluateQualification(criteria);
    expect(result.qualified).toBe(true);
    expect(result.rule).toBe("criterion5_only");
    expect(result.metCount).toBe(2);
  });

  it("rejette une qualification externe sans source", () => {
    const criteria = baseCriteria();
    criteria.externalQualification = { met: true, qualifierName: "RSF" };
    expect(evaluateQualification(criteria).qualified).toBe(false);
  });

  it("rejette une qualification externe sans nom du tiers", () => {
    const criteria = baseCriteria();
    criteria.externalQualification = { met: true, source: "https://x" };
    expect(evaluateQualification(criteria).qualified).toBe(false);
  });

  it("rejette une source faite d'espaces", () => {
    const criteria = baseCriteria();
    criteria.externalQualification = { met: true, source: "   ", qualifierName: "RSF" };
    const result = evaluateQualification(criteria);
    expect(result.qualified).toBe(false);
    expect(result.rule).toBeNull();
  });

  it("rejette une qualification documentée mais marquée non remplie", () => {
    const criteria = baseCriteria();
    criteria.externalQualification = { ...documented, met: false };
    expect(evaluateQualification(criteria).qualified).toBe(false);
  });
});

describe("isQualified", () => {
  it("retourne true quand un juge ou un tiers nommé a qualifié la procédure", () => {
    const criteria = baseCriteria();
    criteria.externalQualification = { ...documented };
    expect(isQualified(criteria)).toBe(true);
  });

  it("retourne false sur trois critères éditoriaux seuls", () => {
    const criteria = baseCriteria();
    criteria.asymmetry.met = true;
    criteria.publicInterest.met = true;
    criteria.disproportion.met = true;
    expect(isQualified(criteria)).toBe(false);
  });
});
