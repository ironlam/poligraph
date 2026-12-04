import { describe, expect, it } from "vitest";
import { pluralityPosition } from "../plurality-position";

describe("pluralityPosition", () => {
  it("retient la position qui réunit le plus de voix", () => {
    expect(pluralityPosition({ forCount: 18, againstCount: 2, abstainCount: 0 })).toBe("POUR");
    expect(pluralityPosition({ forCount: 11, againstCount: 17, abstainCount: 4 })).toBe("CONTRE");
    expect(pluralityPosition({ forCount: 1, againstCount: 2, abstainCount: 4 })).toBe("ABSTENTION");
  });

  it("ne retient rien en cas d'égalité en tête", () => {
    expect(pluralityPosition({ forCount: 4, againstCount: 4, abstainCount: 1 })).toBeNull();
    expect(pluralityPosition({ forCount: 3, againstCount: 0, abstainCount: 3 })).toBeNull();
  });

  it("ne retient rien quand personne n'a voté", () => {
    expect(pluralityPosition({ forCount: 0, againstCount: 0, abstainCount: 0 })).toBeNull();
  });
});
