import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DelegationSpecialeBlock } from "../DelegationSpecialeBlock";

const base = {
  depuis: "2026-12-10",
  president: "Jeanne Martin",
  partielle: "2027-02-07",
  source: { label: "Préfecture du Rhône", url: "https://www.rhone.gouv.fr/arrete.pdf" },
};

describe("DelegationSpecialeBlock", () => {
  it("dit qui administre la commune, depuis quand, et la source", () => {
    const html = renderToStaticMarkup(
      <DelegationSpecialeBlock delegation={base} communeName="Collonges-au-Mont-d'Or" />
    );
    expect(html).toContain("Aucun maire élu");
    expect(html).toContain("Depuis le 10 décembre 2026");
    expect(html).toContain("Présidence de la délégation : Jeanne Martin");
    expect(html).toContain("sans avoir été élue maire");
    expect(html).toContain("Élection partielle : 7 février 2027.");
    expect(html).toContain('href="https://www.rhone.gouv.fr/arrete.pdf"');
  });

  it("ne présente jamais le président comme maire, ni par un lien de fiche", () => {
    const html = renderToStaticMarkup(
      <DelegationSpecialeBlock delegation={base} communeName="Collonges" />
    );
    expect(html).not.toContain("/politiques/");
    expect(html).not.toMatch(/Maire : Jeanne Martin/);
  });

  it("se passe du président et de la partielle quand l'arrêté ne les donne pas", () => {
    const html = renderToStaticMarkup(
      <DelegationSpecialeBlock
        delegation={{
          ...base,
          president: null,
          partielle: null,
          source: { label: "Préfecture", url: null },
        }}
        communeName="Collonges"
      />
    );
    expect(html).not.toContain("Présidence");
    expect(html).not.toContain("partielle");
    expect(html).toContain("Source : Préfecture");
  });
});
