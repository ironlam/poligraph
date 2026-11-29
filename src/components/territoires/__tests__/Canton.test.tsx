import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { CantonConseillers } from "../CantonConseillers";
import { CantonResultats } from "../CantonResultats";
import type { CantonConseiller, CantonTour } from "@/lib/data/territoire-canton";

const conseiller = (lastName: string, gender: string | null, rang: number | null = null) =>
  ({
    firstName: "Camille",
    lastName,
    gender,
    mandateStart: "2021-07-01",
    rang,
  }) satisfies CantonConseiller;

const tour = (round: 1 | 2, binomes: [string, number][]): CantonTour => {
  const total = binomes.reduce((n, [, v]) => n + v, 0);
  return {
    round,
    date: null,
    validVotes: total,
    binomes: binomes.map(([name, votes]) => ({
      name,
      nuance: "BC-DIV",
      votes,
      pct: Math.round((votes / total) * 10000) / 100,
    })),
    importedAt: null,
  };
};

const resultats = (tours: CantonTour[], partagees = 0) => (
  <CantonResultats
    tours={tours}
    binomesCount={3}
    partagees={partagees}
    election={{ slug: "departementales-2021", title: "Élections départementales de 2021" }}
    source={{ label: "Source", url: "https://www.data.gouv.fr/" }}
  />
);

describe("CantonConseillers", () => {
  it("nomme chaque conseiller selon le registre, avec son rang, sans lien vers une fiche", () => {
    const { container } = render(
      <CantonConseillers
        conseillers={[conseiller("A", "F", 1), conseiller("B", "M")]}
        registerDate="2026-11-20"
        departement={{ name: "Finistère", href: "/territoires/departements/finistere" }}
      />
    );
    const text = container.textContent ?? "";
    expect(text).toContain("Conseillère départementale");
    expect(text).toContain("Conseiller départemental");
    expect(text).toContain("1re vice-présidence du conseil départemental");
    expect(text).not.toContain("Chaque canton élit deux conseillers");
    expect(container.querySelector("a[href^='/politiques']")).toBeNull();
  });

  it("dit quand le registre ne liste pas deux conseillers", () => {
    const un = render(
      <CantonConseillers
        conseillers={[conseiller("A", "F")]}
        registerDate={null}
        departement={null}
      />
    );
    expect(un.container.textContent).toContain("n'en liste qu'un");
    const trois = render(
      <CantonConseillers
        conseillers={[conseiller("A", "F"), conseiller("B", "M"), conseiller("C", "F")]}
        registerDate={null}
        departement={null}
      />
    );
    expect(trois.container.textContent).toContain("en liste trois");
  });
});

describe("CantonResultats", () => {
  it("ouvre le dernier tour, met en tête son premier binôme et replie le 1er tour", () => {
    const { container } = render(
      resultats([
        tour(1, [
          ["Binôme A", 500],
          ["Binôme B", 300],
          ["Binôme C", 200],
        ]),
        tour(2, [
          ["Binôme B", 600],
          ["Binôme A", 400],
        ]),
      ])
    );
    const enTete = [...container.querySelectorAll("li")].filter((li) =>
      li.textContent?.includes("En tête")
    );
    expect(enTete).toHaveLength(1);
    expect(enTete[0]!.textContent).toContain("Binôme B");
    expect(container.querySelector("details summary")?.textContent).toContain(
      "1er tour : 3 binômes"
    );
    expect(container.textContent).not.toMatch(/\bélu(e|s)? (au|dès)/);
  });

  it("dit pourquoi la participation manque quand une commune est partagée", () => {
    const { container } = render(
      resultats(
        [
          tour(1, [
            ["Binôme A", 600],
            ["Binôme B", 400],
          ]),
        ],
        2
      )
    );
    expect(container.textContent).toContain("2 communes du canton ne votent ici qu'en partie");
    expect(container.querySelector("details")).toBeNull();
  });

  it("dit l'absence de voix publiées sans inventer de résultat", () => {
    const { container } = render(resultats([]));
    expect(container.textContent).toContain("ne donne aucune voix pour ce canton");
  });
});
