import { describe, expect, it } from "vitest";
import {
  buildCondamnationCountSummary,
  EMPTY_CONDAMNATION_SUMMARY,
} from "./condamnation-count-summary";

describe("buildCondamnationCountSummary", () => {
  it("garde la phrase d'origine quand aucun parti n'est filtré", () => {
    expect(buildCondamnationCountSummary({ totalDefinitif: 7, totalPrononce: 3 })).toBe(
      "7 condamnations définitives · 3 en première instance ou en appel"
    );
  });

  it("accorde au singulier", () => {
    expect(buildCondamnationCountSummary({ totalDefinitif: 1, totalPrononce: 0 })).toBe(
      "1 condamnation définitive"
    );
  });

  it("détaille les condamnations rattachées à un autre parti au moment des faits", () => {
    expect(
      buildCondamnationCountSummary({
        totalDefinitif: 7,
        totalPrononce: 7,
        otherPartyDefinitif: 1,
        otherPartyPrononce: 2,
      })
    ).toBe(
      "7 condamnations définitives, dont 1 rattachée à un autre parti au moment des faits · " +
        "7 en première instance ou en appel, dont 2 rattachées à un autre parti au moment des faits"
    );
  });

  it("n'ajoute rien quand la part vaut zéro", () => {
    expect(
      buildCondamnationCountSummary({
        totalDefinitif: 2,
        totalPrononce: 0,
        otherPartyDefinitif: 0,
      })
    ).toBe("2 condamnations définitives");
  });

  it("borne la part au total affiché", () => {
    expect(
      buildCondamnationCountSummary({
        totalDefinitif: 2,
        totalPrononce: 0,
        otherPartyDefinitif: 5,
      })
    ).toBe("2 condamnations définitives, dont 2 rattachées à un autre parti au moment des faits");
  });

  it("signale une liste vide", () => {
    expect(buildCondamnationCountSummary({ totalDefinitif: 0, totalPrononce: 0 })).toBe(
      EMPTY_CONDAMNATION_SUMMARY
    );
  });
});
