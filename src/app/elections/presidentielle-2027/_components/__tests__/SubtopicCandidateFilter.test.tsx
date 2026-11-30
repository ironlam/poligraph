import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SubtopicCandidateFilter } from "../SubtopicCandidateFilter";

const BASE = "/elections/presidentielle-2027/recherche?sous-theme=retraites";

function items(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const name = index === 0 ? "Élodie Carré" : `Candidat ${String(index).padStart(2, "0")}`;
    const slug = index === 0 ? "elodie-carre" : `candidat-${index}`;
    return { slug, name, count: index + 1, href: `${BASE}&candidat=${slug}` };
  });
}

describe("SubtopicCandidateFilter", () => {
  it("liste chaque candidat en lien sans champ de recherche sous le seuil", () => {
    render(
      <SubtopicCandidateFilter items={items(11)} allHref={BASE} allCount={66} activeSlug={null} />
    );

    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(12);
    expect(screen.getByRole("link", { name: /Tous les candidats/ })).toHaveAttribute(
      "aria-current",
      "true"
    );
  });

  it("réduit la liste à la frappe sans tenir compte des accents ni de la casse", () => {
    render(
      <SubtopicCandidateFilter
        items={items(12)}
        allHref={BASE}
        allCount={78}
        activeSlug="elodie-carre"
      />
    );

    const field = screen.getByRole("searchbox", { name: "Rechercher un candidat" });
    fireEvent.change(field, { target: { value: "elodie car" } });

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", `${BASE}&candidat=elodie-carre`);
    expect(links[0]).toHaveAttribute("aria-current", "true");
    expect(links[0]).toHaveAttribute("rel", "nofollow");
  });

  it("annonce une recherche sans correspondance", () => {
    render(
      <SubtopicCandidateFilter items={items(12)} allHref={BASE} allCount={78} activeSlug={null} />
    );
    const status = screen.getByText("Aucun candidat ne correspond à cette recherche.");
    expect(status).not.toBeVisible();

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });

    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(status).toBeVisible();
  });
});
