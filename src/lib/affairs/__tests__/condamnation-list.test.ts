import { describe, expect, it } from "vitest";
import { buildCondamnationListHref } from "../condamnation-list";

describe("liens de la liste des condamnations", () => {
  it("garde l’URL historique du tri par défaut", () => {
    expect(
      buildCondamnationListHref({ certainty: "etabli", sort: "recent", view: "list", page: 1 })
    ).toBe("/affaires/condamnations?certainty=etabli");
  });
  it("conserve les filtres et le tri sur les liens de pagination", () => {
    expect(
      buildCondamnationListHref({
        mandat: "depute",
        certainty: "etabli",
        parti: "rn",
        sort: "date",
        view: "list",
        page: 2,
      })
    ).toBe("/affaires/condamnations?mandat=depute&certainty=etabli&parti=rn&sort=date&page=2");
  });
  it("ne transporte aucun filtre inapplicable dans les statistiques", () => {
    expect(
      buildCondamnationListHref({
        mandat: "locaux",
        certainty: "prononcee",
        parti: "rn",
        sort: "severity",
        view: "stats",
        page: 3,
      })
    ).toBe("/affaires/condamnations?mandat=locaux&view=stats");
  });
});
