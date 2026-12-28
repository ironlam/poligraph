import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { Agir } from "../Agir";

const hors = (container: HTMLElement) => {
  const clone = container.cloneNode(true) as HTMLElement;
  // What stays on screen while every way is folded: all but the content under each summary.
  clone.querySelectorAll("details > :not(summary)").forEach((el) => el.remove());
  return clone.textContent ?? "";
};

describe("Agir", () => {
  it("replie chaque voie derrière une ligne, le tribunal du territoire sur celle du recours", () => {
    const { container } = render(<Agir departmentCode="29" />);
    const voies = [...container.querySelectorAll("li > details")];
    expect(voies).toHaveLength(6);
    expect(voies.filter((d) => d.hasAttribute("open"))).toHaveLength(0);
    expect(voies.map((d) => d.querySelector("summary")?.textContent)).toEqual([
      "Assister au conseil municipal",
      "Obtenir un document",
      "Contacter la mairie",
      "Demander une consultation",
      "S'inscrire pour voter",
      "Contester une décisiontribunal administratif siégeant à Rennes",
    ]);
    // Folded, the block shows no legal text and no link, only the lines and the warning.
    const replie = hors(container);
    expect(replie).not.toContain("Les séances du conseil municipal sont publiques.");
    expect(replie).toContain("ne remplace pas un conseil juridique");
    // Every text and every source is still in the page, inside its line.
    for (const details of voies) {
      expect(details.querySelector("p")?.textContent).toBeTruthy();
      expect(details.querySelectorAll("a[href^='https://']").length).toBeGreaterThan(0);
    }
    expect(voies.at(-1)?.textContent).toContain("en principe celui qui siège à Rennes.");
  });

  const coordonnees = {
    modifieLe: "2026-09-01",
    fiche: {
      nom: "Mairie - Quimper",
      adresse: {
        lignes: ["Hôtel de ville", "44 place Saint-Corentin"],
        codePostal: "29000",
        commune: "Quimper",
      },
      adressePostale: { lignes: ["CS 26004"], codePostal: "29107", commune: "Quimper Cedex" },
      telephone: "02 98 98 89 89",
      courriel: "contact@quimper.example",
      siteWeb: "https://www.quimper.example/",
      horaires: [
        { du: "Lundi", au: "Vendredi", heures: [["08:30", "17:00"]] as [string, string][] },
      ],
      horairesNote: null,
      ficheUrl: "https://lannuaire.service-public.gouv.fr/bretagne/finistere/abc",
    },
  };
  const voie = (container: HTMLElement, titre: string) =>
    [...container.querySelectorAll("li > details")].find(
      (d) => d.querySelector("h3")?.textContent === titre
    )!;

  it("donne les coordonnées de la fiche officielle, chacune sous la voie qui en a besoin", () => {
    const { container } = render(<Agir departmentCode="29" coordonnees={coordonnees} />);

    // The town hall is the rule, not the place of a given session: the address is given as the
    // address of the town hall, next to the sentence that says the council may sit elsewhere.
    const assister = voie(container, "Assister au conseil municipal");
    expect(assister.textContent).toContain("ou dans un autre lieu de la commune");
    expect(assister.textContent).toContain(
      "MairieHôtel de ville, 44 place Saint-Corentin, 29000 Quimper"
    );
    expect(assister.querySelector('a[href="https://www.quimper.example/"]')?.textContent).toContain(
      "quimper.example"
    );
    expect(assister.textContent).not.toContain("02 98 98 89 89");

    const documents = voie(container, "Obtenir un document");
    expect(documents.textContent).toContain("ÉcrireCS 26004, 29107 Quimper Cedex");
    expect(documents.querySelector('a[href="mailto:contact@quimper.example"]')).not.toBeNull();

    const contacter = voie(container, "Contacter la mairie");
    expect(contacter.querySelector('a[href="tel:0298988989"]')?.textContent).toBe("02 98 98 89 89");
    expect(contacter.textContent).toContain("Lundi au vendredi : 8 h 30 à 17 h");
    // The sheet is the source, dated by the directory, in place of its front page.
    const sources = [...contacter.querySelectorAll("ul a[target='_blank']")].map((a) => [
      a.getAttribute("href"),
      a.textContent,
    ]);
    expect(sources).toContainEqual([
      coordonnees.fiche.ficheUrl,
      "Annuaire de l'administration, fiche modifiée le 1 septembre 2026 (nouvel onglet)",
    ]);
    expect(
      contacter.querySelector('a[href="https://lannuaire.service-public.gouv.fr/"]')
    ).toBeNull();

    // The ways that need no address stay as they are.
    expect(voie(container, "S'inscrire pour voter").querySelector("dl")).toBeNull();
  });

  it("garde le texte général et le lien vers l'annuaire quand la fiche manque", () => {
    const { container } = render(<Agir departmentCode="29" coordonnees={null} />);
    expect(container.querySelector("dl")).toBeNull();
    expect(
      voie(container, "Contacter la mairie").querySelector(
        'a[href="https://lannuaire.service-public.gouv.fr/"]'
      )
    ).not.toBeNull();
  });

  it("n'écrit que les lignes que la fiche renseigne", () => {
    const fiche = {
      ...coordonnees.fiche,
      adresse: null,
      adressePostale: null,
      courriel: null,
      siteWeb: null,
      horaires: [],
    };
    const { container } = render(
      <Agir departmentCode="29" coordonnees={{ ...coordonnees, fiche }} />
    );
    // Nothing to show under the first two ways: no empty list, no link to the sheet.
    expect(voie(container, "Assister au conseil municipal").querySelector("dl")).toBeNull();
    expect(voie(container, "Obtenir un document").innerHTML).not.toContain("fiche modifiée");
    const contacter = voie(container, "Contacter la mairie");
    expect([...contacter.querySelectorAll("dt")].map((dt) => dt.textContent)).toEqual([
      "Téléphone",
    ]);
  });

  it("ne dit pas où siège le conseil là où la règle n'a pas été vérifiée", () => {
    for (const code of ["67", "987"]) {
      const { container } = render(<Agir departmentCode={code} coordonnees={coordonnees} />);
      const assister = voie(container, "Assister au conseil municipal");
      expect(assister.querySelector("p")?.textContent).toBe(
        "Les séances du conseil municipal sont publiques."
      );
      expect(assister.querySelector("dl")).toBeNull();
      expect(voie(container, "Contacter la mairie").querySelector("dl")).not.toBeNull();
    }
  });

  it("donne les coordonnées d'un conseil départemental sans dire où il siège", () => {
    const { container } = render(
      <Agir niveau="departement" departmentCode="29" coordonnees={coordonnees} />
    );
    expect(voie(container, "Assister au conseil départemental").querySelector("dl")).toBeNull();
    expect(
      voie(container, "Contacter le conseil départemental").querySelector("dl")
    ).not.toBeNull();
  });

  it("ne nomme aucun tribunal sur la ligne d'une région", () => {
    const { container } = render(<Agir niveau="region" />);
    const recours = [...container.querySelectorAll("summary")].at(-1);
    expect(recours?.textContent).toBe("Contester une décision");
  });
});
