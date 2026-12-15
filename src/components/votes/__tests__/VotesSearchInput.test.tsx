import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { VotesSearchInput } from "../VotesSearchInput";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  updateParams: vi.fn(),
  params: new URLSearchParams(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/hooks/useFilterParams", () => ({
  useFilterParams: () => ({
    searchParams: mocks.params,
    isPending: false,
    updateParams: mocks.updateParams,
  }),
}));

const suggestions = {
  scrutins: [
    {
      slug: "scrutin-retraites-an",
      title: "Report de l'âge légal de départ à la retraite",
      chamber: "AN",
      votingDate: "2026-03-02T10:00:00.000Z",
    },
    {
      slug: "scrutin-retraites-senat",
      title: "Report de l'âge légal de départ à la retraite",
      chamber: "SENAT",
      votingDate: "2026-03-09T10:00:00.000Z",
    },
  ],
};

function renderSearch(value = "") {
  render(<VotesSearchInput id="votes-test" value={value} />);
  const input = screen.getByRole("combobox", { name: "Rechercher un scrutin" });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "retraite" } });
  return input;
}

describe("Suggestions du listing des votes", () => {
  beforeEach(() => {
    mocks.push.mockReset();
    mocks.updateParams.mockReset();
    mocks.params = new URLSearchParams(
      "chamber=SENAT&type=amendements&filter=expliques&sort=close&page=2&search=ancien"
    );
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => suggestions }));
  });

  it("demande les suggestions dans le périmètre des filtres actifs, sans tri ni page", async () => {
    renderSearch();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const request = new URL(vi.mocked(fetch).mock.calls[0]![0] as string, "https://poligraph.fr");
    expect(request.pathname).toBe("/api/search/votes");
    expect(Object.fromEntries(request.searchParams)).toEqual({
      chamber: "SENAT",
      type: "amendements",
      filter: "expliques",
      q: "retraite",
    });
  });

  it("distingue deux titres proches par la chambre et la date, et ouvre le scrutin", async () => {
    const input = renderSearch();
    await screen.findByRole("group", { name: "Scrutins" });
    const links = screen.getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "/parlement/votes/scrutin-retraites-an");
    expect(links[0]).toHaveTextContent("Assemblée nationale, 2 mars 2026");
    expect(links[1]).toHaveTextContent("Sénat, 9 mars 2026");

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(mocks.push).toHaveBeenCalledWith("/parlement/votes/scrutin-retraites-senat");
    expect(mocks.updateParams).not.toHaveBeenCalled();
  });

  it("Entrée sans choix soumet la recherche libre en gardant les filtres", async () => {
    const input = renderSearch("ancien");
    await screen.findByRole("listbox");
    // Default prevented: Chrome would otherwise empty the search field while closing the list.
    expect(fireEvent.keyDown(input, { key: "Escape" })).toBe(false);
    expect(screen.getByRole("listbox", { hidden: true })).not.toBeVisible();
    expect(input).toHaveValue("retraite");
    // List already closed: Escape keeps its native behaviour.
    expect(fireEvent.keyDown(input, { key: "Escape" })).toBe(true);
    fireEvent.submit(input.closest("form")!);
    expect(mocks.updateParams).toHaveBeenCalledWith({ search: "retraite" }, { mode: "replace" });
    expect(mocks.push).not.toHaveBeenCalled();

    // Without JavaScript, the form itself carries the filters and the sort to the listing.
    const form = input.closest("form")!;
    expect(form).toHaveAttribute("action", "/parlement/votes");
    expect(Object.fromEntries(new FormData(form))).toEqual({
      chamber: "SENAT",
      type: "amendements",
      filter: "expliques",
      sort: "close",
      search: "retraite",
    });
  });

  it("garde la recherche libre si le réseau échoue", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("offline"));
    const input = renderSearch();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByRole("option")).toBeNull();
    fireEvent.submit(input.closest("form")!);
    expect(mocks.updateParams).toHaveBeenCalledWith({ search: "retraite" }, { mode: "replace" });
  });
});
