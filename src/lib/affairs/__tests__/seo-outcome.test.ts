import { describe, expect, it } from "vitest";
import { outcomeFirstSeo } from "@/lib/affairs/seo-outcome";

const base = {
  title: "Affaire des marchés publics",
  description: "Le tribunal correctionnel a statué sur des soupçons de favoritisme.",
};

describe("outcomeFirstSeo (RGPD art. 10)", () => {
  it.each([
    ["RELAXE", "Relaxe"],
    ["ACQUITTEMENT", "Acquittement"],
    ["NON_LIEU", "Non-lieu"],
    ["CLASSEMENT_SANS_SUITE", "Classement sans suite"],
    ["PRESCRIPTION", "Action publique éteinte par prescription"],
  ] as const)("met l'issue %s en tête pour la personne mise en cause", (status, label) => {
    const seo = outcomeFirstSeo({ ...base, status, involvement: "DIRECT" });

    expect(seo.title).toBe(`${label} : ${base.title}`);
    expect(seo.description.startsWith(`${label}. `)).toBe(true);
    expect(seo.description.length).toBeLessThanOrEqual(160);
  });

  it("ne répète pas une issue déjà dans le titre", () => {
    const seo = outcomeFirstSeo({
      ...base,
      title: "Relaxe d'un maire dans l'affaire des marchés",
      status: "RELAXE",
      involvement: "DIRECT",
    });

    expect(seo.title).toBe("Relaxe d'un maire dans l'affaire des marchés");
  });

  it("laisse une condamnation ou une procédure en cours telle quelle", () => {
    for (const status of ["CONDAMNATION_DEFINITIVE", "MISE_EN_EXAMEN"] as const) {
      expect(outcomeFirstSeo({ ...base, status, involvement: "DIRECT" })).toEqual(base);
    }
  });

  it("n'attribue pas l'issue du dossier à un témoin ou une victime", () => {
    for (const involvement of ["INDIRECT", "VICTIM", "MENTIONED_ONLY"] as const) {
      expect(outcomeFirstSeo({ ...base, status: "RELAXE", involvement })).toEqual(base);
    }
  });
});
