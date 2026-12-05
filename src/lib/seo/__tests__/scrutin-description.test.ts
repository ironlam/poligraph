import { describe, expect, it } from "vitest";
import { scrutinMetaDescription } from "@/lib/seo/scrutin-description";

describe("description d'une page scrutin", () => {
  it("saute l'intertitre « De quoi s'agit-il ? » et garde la première phrase", () => {
    const impact =
      "**De quoi s'agit-il ?**\n\nLes députés ont examiné une proposition de loi sur l'assurance face au climat. Ce texte organise une réponse nationale.\n\n**Ce qui était proposé**\nUn fonds.";
    expect(scrutinMetaDescription(impact)).toBe(
      "Les députés ont examiné une proposition de loi sur l'assurance face au climat."
    );
  });

  it("lit la réponse écrite sur la ligne de l'intertitre", () => {
    expect(
      scrutinMetaDescription("**De quoi s'agit-il ?** Les sénateurs ont rejeté la motion. Suite.")
    ).toBe("Les sénateurs ont rejeté la motion.");
  });

  it("retire le gras et coupe au mot une phrase trop longue", () => {
    const long = `## Contexte\nLe texte **modifie** ${"les règles applicables aux collectivités ".repeat(8)}.`;
    const description = scrutinMetaDescription(long)!;
    expect(description).not.toContain("**");
    expect(description.length).toBeLessThanOrEqual(160);
    expect(description.endsWith("…")).toBe(true);
  });

  it("ne coupe pas sur une abréviation ou un nombre décimal", () => {
    expect(scrutinMetaDescription("Le budget atteint 3,5 Md€ selon M. Dupont. Fin.")).toBe(
      "Le budget atteint 3,5 Md€ selon M. Dupont."
    );
  });

  it("ne garde ni lien ni italique du markdown", () => {
    expect(
      scrutinMetaDescription(
        "L'Assemblée a examiné une [proposition de loi sur les médias](/parlement/dossiers/x) et le projet *visant la relance*. Suite."
      )
    ).toBe(
      "L'Assemblée a examiné une proposition de loi sur les médias et le projet visant la relance."
    );
  });

  it("rend null sans explication, ou quand elle ne contient que des intertitres", () => {
    expect(scrutinMetaDescription(null)).toBeNull();
    expect(scrutinMetaDescription("**De quoi s'agit-il ?**\n")).toBeNull();
  });
});
