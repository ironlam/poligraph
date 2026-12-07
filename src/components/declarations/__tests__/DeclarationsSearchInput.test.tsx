import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DeclarationsSearchInput } from "../DeclarationsSearchInput";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const suggestions = {
  people: [
    { slug: "jean-dupont-nord", fullName: "Jean Dupont", party: "LR", latestYear: 2024 },
    { slug: "jean-dupont-var", fullName: "Jean Dupont", party: null, latestYear: 2022 },
  ],
};
const response = (data = suggestions) => ({ ok: true, json: async () => data });

function renderSearch(partyFilter = "party-1", sortOption = "income") {
  const onSearch = vi.fn();
  render(
    <DeclarationsSearchInput
      id="declarations-test"
      value=""
      partyFilter={partyFilter}
      sortOption={sortOption}
      onSearch={onSearch}
    />
  );
  const input = screen.getByRole("combobox", { name: "Rechercher un élu" });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "dupont" } });
  return { input, onSearch };
}

describe("Suggestions du patrimoine", () => {
  beforeEach(() => {
    push.mockReset();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response()));
  });

  it("mène aux déclarations de la fiche et distingue les homonymes", async () => {
    const { input } = renderSearch();
    await screen.findByRole("group", { name: "Élus déclarants" });
    expect(
      screen.getByRole("link", { name: /Jean Dupont LR, dernière déclaration 2024/ })
    ).toHaveAttribute("href", "/politiques/jean-dupont-nord?tab=patrimoine");
    expect(
      screen.getByRole("link", { name: /Jean Dupont dernière déclaration 2022/ })
    ).toHaveAttribute("href", "/politiques/jean-dupont-var?tab=patrimoine");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/politiques/jean-dupont-nord?tab=patrimoine");
  });

  it("transmet le parti actif à la requête et garde parti et tri dans le formulaire", async () => {
    const { input } = renderSearch();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const request = new URL(vi.mocked(fetch).mock.calls[0]![0] as string, "https://poligraph.fr");
    expect(request.pathname).toBe("/api/search/declarations");
    expect(Object.fromEntries(request.searchParams)).toEqual({ party: "party-1", q: "dupont" });
    const form = input.closest("form")!;
    expect(form).toHaveAttribute("action", "/declarations-et-patrimoine");
    expect(Object.fromEntries(new FormData(form))).toEqual({
      party: "party-1",
      sort: "income",
      search: "dupont",
    });
  });

  it("sans filtre, n'ajoute ni parti ni tri par défaut", async () => {
    const { input } = renderSearch("", "portfolio");
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(vi.mocked(fetch).mock.calls[0]![0]).toBe("/api/search/declarations?q=dupont");
    expect(Object.fromEntries(new FormData(input.closest("form")!))).toEqual({ search: "dupont" });
  });

  it("Échap ferme les suggestions puis la soumission reste une recherche libre", async () => {
    const { input, onSearch } = renderSearch();
    await screen.findByRole("listbox");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input).toHaveAttribute("aria-expanded", "false");
    fireEvent.submit(input.closest("form")!);
    expect(onSearch).toHaveBeenCalledWith("dupont");
    expect(push).not.toHaveBeenCalled();
  });

  it("une erreur réseau ou une liste vide laisse la recherche libre", async () => {
    vi.mocked(fetch).mockResolvedValue(response({ people: [] }) as unknown as Response);
    const { input, onSearch } = renderSearch();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(input).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button", { name: "Rechercher" }));
    expect(onSearch).toHaveBeenCalledWith("dupont");
  });
});
