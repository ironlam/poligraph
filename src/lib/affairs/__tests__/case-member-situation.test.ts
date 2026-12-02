import { describe, it, expect } from "vitest";
import { getCaseMemberSituation, type CaseMemberSituationInput } from "../case-member-situation";

const ALIVE: CaseMemberSituationInput = {
  status: "POURVOI_EN_CASSATION",
  involvement: "DIRECT",
  jurisdictionOrder: "PENAL",
  politician: { civility: "Mme", deathDate: null },
};
const DEATH = new Date("2025-01-07T00:00:00Z");

describe("getCaseMemberSituation", () => {
  it("shows the exact public label of the fiche's status", () => {
    expect(getCaseMemberSituation(ALIVE)).toBe(
      "Condamnation non définitive, pourvoi en cassation en cours"
    );
  });

  it("replaces a pending stage by the death when the person died before any judgment", () => {
    const s = getCaseMemberSituation({
      ...ALIVE,
      status: "RENVOI_TRIBUNAL",
      politician: { civility: "M.", deathDate: DEATH },
    });
    expect(s).toBe("Mort le 7 janvier 2025 sans avoir été jugé");
  });

  it("agrees the death mention in the feminine", () => {
    const s = getCaseMemberSituation({
      ...ALIVE,
      status: "MISE_EN_EXAMEN",
      politician: { civility: "Mme", deathDate: DEATH },
    });
    expect(s).toBe("Morte le 7 janvier 2025 sans avoir été jugée");
  });

  it("keeps a ruling for a person who died after it", () => {
    const s = getCaseMemberSituation({
      ...ALIVE,
      status: "CONDAMNATION_DEFINITIVE",
      politician: { civility: "M.", deathDate: DEATH },
    });
    expect(s).toBe("Condamnation définitive");
  });

  it("shows the involvement, never a status, for a person who is not accused", () => {
    const s = getCaseMemberSituation({ ...ALIVE, involvement: "VICTIM" });
    expect(s).toBe("Victime");
  });
});
