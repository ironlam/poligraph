import { describe, expect, it } from "vitest";
import { candidateDescription } from "../candidate-description";

describe("candidateDescription", () => {
  it("preserves generic wording below ten published measures", () => {
    expect(
      candidateDescription("Personne Test", {
        measureCount: 9,
        themesCoveredCount: 1,
        topThemes: ["RETRAITES"],
      })
    ).toBe(
      "Les mesures documentées de Personne Test pour la présidentielle 2027, par thème, avec leurs sources."
    );
  });
  it.each([
    "David Lisnard",
    "Jean-Luc Mélenchon",
    "Marine Le Pen",
    "Marine Tondelier",
    "Édouard Philippe",
  ])("applies one neutral template to %s", (name) => {
    const text = candidateDescription(name, {
      measureCount: 406,
      themesCoveredCount: 16,
      topThemes: ["RETRAITES", "SECURITE_JUSTICE", "ECONOMIE_BUDGET"],
    });
    expect(text).toContain(
      `406 mesures documentées de ${name} pour 2027 sur 16 thèmes, avec leurs sources.`
    );
    expect(text.length).toBeLessThanOrEqual(155);
    expect(text).toContain("Comparez avec les autres candidats.");
  });
  it("formats counts in French and handles one theme", () => {
    const text = candidateDescription("A", {
      measureCount: 1534,
      themesCoveredCount: 1,
      topThemes: ["RETRAITES"],
    });
    expect(text).toContain((1534).toLocaleString("fr-FR"));
    expect(text).toContain("1 thème,");
    expect(text).toContain("Retraites.");
  });
  it("keeps whole theme labels and a bounded description even for long names", () => {
    const text = candidateDescription("Un nom particulièrement long ".repeat(10), {
      measureCount: 10,
      themesCoveredCount: 3,
      topThemes: ["RETRAITES"],
    });
    expect(text.length).toBeLessThanOrEqual(155);
    expect(text).toMatch(/…$/);
  });
});
