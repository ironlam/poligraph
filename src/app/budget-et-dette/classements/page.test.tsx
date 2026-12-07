import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import Rankings from "./page";
const lyonSource = "https://madada.fr/request/note_de_frais_realisee_par_le_ma#incoming-11863";
const lyonArchive = expect.stringContaining("/response/11863/attach/4/");

vi.mock("@/lib/budget/edition", async () => ({
  getBudgetEdition: async () => (await import("@/data/budget/snapshot.json")).default,
}));

it("rapproche le registre lyonnais du total publié sans confondre mandats et notes", async () => {
  render(await Rankings({ searchParams: Promise.resolve({ registre: lyonSource, tri: "notes" }) }));
  const row = screen.getByRole("row", { name: /GRÉGORY DOUCET/ });
  expect(within(row).getByText("46")).toBeVisible();
  expect(within(row).getByText(/4\s081,71\s€/)).toBeVisible();
  expect(within(row).getByRole("link")).toHaveAttribute(
    "href",
    expect.stringContaining("territoire=69123")
  );
  expect(screen.queryByRole("columnheader", { name: "Avec note de frais" })).toBeNull();
  expect(screen.getByRole("link", { name: /justificatifs fournis par la mairie/ })).toHaveAttribute(
    "href",
    lyonArchive
  );
});

it("classe chaque période européenne séparément et relie chaque montant à son rapport", async () => {
  render(await Rankings({ searchParams: Promise.resolve({}) }));
  const annual = screen.getByRole("table", { name: "Année 2025" });
  const semester = screen.getByRole("table", { name: "Premier semestre 2026" });
  expect(within(annual).getAllByRole("row")[1]).toHaveTextContent("Raphaël Glucksmann");
  expect(within(semester).getAllByRole("row")[1]).toHaveTextContent("Marie Toussaint");
  for (const table of [annual, semester]) {
    expect(within(table).queryByText("Leila Chaibi")).toBeNull();
    for (const row of within(table).getAllByRole("row").slice(1)) {
      expect(within(row).getByRole("link")).toHaveAttribute(
        "href",
        expect.stringMatching(
          /^https:\/\/www\.europarl\.europa\.eu\/pdf\/meps\/geaDeclarations\/.+\.PDF$/
        )
      );
    }
  }
});

it("reprend les 53 coûts de déplacement de Paris sans décompter des factures", async () => {
  render(
    await Rankings({
      searchParams: Promise.resolve({
        registre: "https://madada.fr/request/demande_de_communication_des_not_709#incoming-9973",
      }),
    })
  );
  const row = screen.getByRole("row", { name: /ANNE HIDALGO/ });
  expect(within(row).getByText("53")).toBeVisible();
  expect(within(row).getByText(/125\s252,07\s€/)).toBeVisible();
  expect(screen.getByRole("link", { name: /Paris · relevé des déplacements/ })).toHaveAttribute(
    "href",
    expect.stringContaining("/response/9973/attach/4/")
  );
  expect(screen.queryByRole("columnheader", { name: "Avec note de frais" })).toBeNull();
});
