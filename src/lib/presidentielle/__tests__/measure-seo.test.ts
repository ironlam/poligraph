import { describe, expect, it } from "vitest";
import {
  MEASURE_TITLE_MAX_LENGTH,
  buildMeasureSeoDescription,
  buildMeasureSeoTitle,
  truncateAtWord,
} from "../measure-seo";

describe("measure SEO", () => {
  it("produit une description bornée et centrée sur l'élection", () => {
    const description = buildMeasureSeoDescription({
      candidateName: "Gabriel Attal",
      themeLabel: "Logement & Urbanisme",
      text: "Créer des logements supplémentaires par surélévation des bâtiments existants.",
      details: null,
    });
    expect(description).toContain("Présidentielle 2027");
    expect(description).toContain("Gabriel Attal");
    expect(description.length).toBeLessThanOrEqual(160);
  });

  it("coupe entre deux mots", () => {
    expect(truncateAtWord("un deux trois quatre", 14)).toBe("un deux trois…");
  });

  // #1573: the served title reached 108 characters with " | Présidentielle 2027 | Poligraph".
  it("borne le title, suffixe du site compris, en gardant le nom du candidat", () => {
    const title = buildMeasureSeoTitle(
      "Juan Branco",
      "Soumettre à référendum le remplacement du système actuel de désignation des élus"
    );
    expect(title.startsWith("Juan Branco : Soumettre à référendum")).toBe(true);
    expect(title).not.toContain("Présidentielle 2027");
    expect(`${title} | Poligraph`.length).toBeLessThanOrEqual(MEASURE_TITLE_MAX_LENGTH);
  });

  it("garde une mesure courte entière", () => {
    expect(buildMeasureSeoTitle("Alix Dupont", "Baisser la TVA.")).toBe(
      "Alix Dupont : Baisser la TVA."
    );
  });
});
