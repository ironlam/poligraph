import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ScrutinResultCard } from "@/components/votes/ScrutinResultCard";

const censure = (seatsFilled: number | null) =>
  render(
    <ScrutinResultCard
      votesFor={331}
      votesAgainst={0}
      votesAbstain={0}
      source={null}
      isMotionDeCensure
      seatsFilled={seatsFilled}
    />
  );

describe("ScrutinResultCard, motion de censure", () => {
  // Regression: 289 was hardcoded, wrong for 13 of the 57 motions (288 or 287 with vacant seats).
  it("affiche la majorité du jour, pas 289 en dur", () => {
    censure(574);
    expect(screen.getByText("288 nécessaires (majorité absolue)")).toBeInTheDocument();
    expect(screen.getByText(/\(288 sur 574 sièges pourvus ce jour-là\)/)).toBeInTheDocument();
  });

  it("garde 289 quand les 577 sièges sont pourvus", () => {
    censure(577);
    expect(screen.getByText("289 nécessaires (majorité absolue)")).toBeInTheDocument();
  });

  it("n'affiche aucun seuil sans décompte officiel lisible", () => {
    censure(null);
    expect(screen.queryByText(/nécessaires/)).not.toBeInTheDocument();
    expect(screen.queryByText(/sièges pourvus/)).not.toBeInTheDocument();
    expect(screen.getByText("331 voix pour la censure")).toBeInTheDocument();
  });
});

describe("ScrutinResultCard, scrutin ordinaire", () => {
  const card = (monDeputeHref: string | null) =>
    render(
      <ScrutinResultCard
        votesFor={19}
        votesAgainst={56}
        votesAbstain={2}
        result="REJECTED"
        source={{
          label: "Assemblée nationale",
          url: "https://www.assemblee-nationale.fr/dyn/17/scrutins/10348",
        }}
        isMotionDeCensure={false}
        seatsFilled={null}
        monDeputeHref={monDeputeHref}
      />
    );

  it("décrit la barre en mots et affiche le résultat officiel", () => {
    card(null);
    expect(
      screen.getByRole("img", { name: "19 pour, 56 contre, 2 abstentions sur 77 votants" })
    ).toBeInTheDocument();
    expect(screen.getByText("Rejeté")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Résultat officiel" })).toBeInTheDocument();
  });

  it("lie la source, et la recherche du député seulement quand elle est fournie", () => {
    card(null);
    expect(screen.queryByText("Comment a voté mon député ?")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Voir sur le site de l'Assemblée/ }).getAttribute("href")
    ).toBe("https://www.assemblee-nationale.fr/dyn/17/scrutins/10348");
  });

  it("affiche le lien vers mon député quand la rubrique est ouverte", () => {
    card("/mon-depute");
    expect(
      screen.getByRole("link", { name: /Comment a voté mon député/ }).getAttribute("href")
    ).toBe("/mon-depute");
  });
});
