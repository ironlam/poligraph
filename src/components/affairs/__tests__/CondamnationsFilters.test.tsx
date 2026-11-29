import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { CondamnationsFilters } from "@/components/affairs/CondamnationsFilters";

const parties = [{ slug: "rn", shortName: "RN", name: "Rassemblement national" }];

describe("CondamnationsFilters", () => {
  it("offers the certainty filter in the list view", () => {
    render(
      <CondamnationsFilters current={{ certainty: "tous", view: "list" }} parties={parties} />
    );
    expect(screen.getByRole("radiogroup", { name: "Niveau de décision" })).toBeInTheDocument();
  });

  // #957: the per-party rate counts final convictions only, so a certainty
  // choice there would change nothing on screen.
  it("hides the certainty filter in the per-party rate view", () => {
    render(
      <CondamnationsFilters current={{ certainty: "prononcee", view: "stats" }} parties={parties} />
    );
    expect(screen.queryByRole("radiogroup", { name: "Niveau de décision" })).toBeNull();
  });

  // The rate table already lists every party, each row linking to its convictions.
  it("hides the party filter in the per-party rate view", () => {
    render(
      <CondamnationsFilters current={{ certainty: "tous", view: "stats" }} parties={parties} />
    );
    expect(screen.queryByText("Filtrer par parti")).toBeNull();
  });

  it("drops the party from the link to the per-party rate view", () => {
    render(
      <CondamnationsFilters
        current={{ certainty: "tous", view: "list", parti: "rn" }}
        parties={parties}
      />
    );
    const statsLink = screen.getByRole("radio", { name: "Taux par parti" });
    expect(statsLink.getAttribute("href")).toBe("/affaires/condamnations?view=stats");
  });

  // A bookmarked ?view=stats&parti=rn must not revive hidden filters on the way back.
  it("clears the hidden party and certainty when leaving the rate view", () => {
    render(
      <CondamnationsFilters
        current={{ certainty: "prononcee", view: "stats", parti: "rn" }}
        parties={parties}
      />
    );
    const listLink = screen.getByRole("radio", { name: "Liste" });
    expect(listLink.getAttribute("href")).toBe("/affaires/condamnations");
  });

  it("drops certainty from the link to the per-party rate view", () => {
    render(
      <CondamnationsFilters current={{ certainty: "prononcee", view: "list" }} parties={parties} />
    );
    const statsLink = screen.getByRole("radio", { name: "Taux par parti" });
    expect(statsLink.getAttribute("href")).toBe("/affaires/condamnations?view=stats");
  });
  it("conserve les filtres dans les tris et le tri dans les filtres, en revenant à la première page", () => {
    render(
      <CondamnationsFilters
        current={{
          mandat: "depute",
          certainty: "etabli",
          parti: "rn",
          sort: "date",
          view: "list",
          page: 2,
        }}
        parties={parties}
      />
    );
    expect(screen.getByRole("radio", { name: "Gravité" })).toHaveAttribute(
      "href",
      "/affaires/condamnations?mandat=depute&certainty=etabli&parti=rn&sort=severity"
    );
    expect(screen.getByRole("radio", { name: "Sénateurs" })).toHaveAttribute(
      "href",
      "/affaires/condamnations?mandat=senateur&certainty=etabli&parti=rn&sort=date"
    );
    expect(screen.getByRole("radio", { name: "Récentes et graves" })).toHaveAttribute(
      "href",
      "/affaires/condamnations?mandat=depute&certainty=etabli&parti=rn"
    );
  });

  it("ne propose pas de tri dans la vue statistique", () => {
    render(
      <CondamnationsFilters
        current={{ certainty: "etabli", sort: "severity", view: "stats" }}
        parties={parties}
      />
    );
    expect(screen.queryByRole("radiogroup", { name: "Trier par" })).toBeNull();
    expect(screen.getByRole("radio", { name: "Liste" })).toHaveAttribute(
      "href",
      "/affaires/condamnations"
    );
  });
});
