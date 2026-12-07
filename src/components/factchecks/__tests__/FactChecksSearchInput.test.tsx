import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FactChecksSearchInput } from "../FactChecksSearchInput";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const suggestions = {
  people: [{ slug: "jordan-bardella", fullName: "Jordan Bardella", party: "RN" }],
  factChecks: [
    {
      slug: "2026-09-01-verif-immigres",
      title: "Seuls 10 % des immigrés entrent-ils légalement en France avec du travail ?",
      source: "TF1 Info",
      publishedAt: "2026-09-01T15:36:06.000Z",
    },
  ],
};
const response = (data = suggestions) => ({ ok: true, json: async () => data });
const filters = { source: "TF1 Info", verdict: "faux", politician: "", directOnly: "1" };

function renderSearch(value = "") {
  const onSearch = vi.fn();
  render(
    <FactChecksSearchInput id="fc-test" value={value} filters={filters} onSearch={onSearch} />
  );
  const input = screen.getByRole("combobox", { name: "Rechercher une déclaration" });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "bardella" } });
  return { input, onSearch };
}

describe("Suggestions des fact-checks", () => {
  beforeEach(() => {
    push.mockReset();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response()));
  });

  it("demande les suggestions avec les filtres actifs", async () => {
    renderSearch();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const request = new URL(vi.mocked(fetch).mock.calls[0]![0] as string, "https://poligraph.fr");
    expect(request.pathname).toBe("/api/search/factchecks");
    expect(Object.fromEntries(request.searchParams)).toEqual({
      source: "TF1 Info",
      verdict: "faux",
      directOnly: "1",
      q: "bardella",
    });
  });

  it("ouvre la vérification, ou la liste filtrée de la personne en gardant les filtres", async () => {
    const { input } = renderSearch();
    await screen.findByRole("group", { name: "Vérifications" });
    expect(screen.getAllByRole("option")).toHaveLength(2);

    const person = screen.getByRole("link", { name: /Jordan Bardella RN, voir ses vérifications/ });
    const url = new URL(person.getAttribute("href")!, "https://poligraph.fr");
    expect(url.pathname).toBe("/factchecks");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      source: "TF1 Info",
      verdict: "faux",
      politician: "jordan-bardella",
      directOnly: "1",
    });

    const factCheck = screen.getByRole("link", { name: /Seuls 10 %/ });
    expect(factCheck).toHaveAttribute("href", "/factchecks/2026-09-01-verif-immigres");
    expect(factCheck).toHaveTextContent("TF1 Info, 1 septembre 2026");
    expect(factCheck.textContent).not.toMatch(/faux|vrai|trompeur/i);

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/factchecks/2026-09-01-verif-immigres");
  });

  it("remplace la personne déjà filtrée plutôt que de la cumuler", async () => {
    const onSearch = vi.fn();
    render(
      <FactChecksSearchInput
        id="fc-person"
        value=""
        filters={{ ...filters, politician: "marine-le-pen" }}
        onSearch={onSearch}
      />
    );
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "bardella" } });
    const person = await screen.findByRole("link", { name: /Jordan Bardella/ });
    const url = new URL(person.getAttribute("href")!, "https://poligraph.fr");
    expect(url.searchParams.getAll("politician")).toEqual(["jordan-bardella"]);
  });

  it("Échap ferme les suggestions et Entrée soumet la recherche libre avec les filtres", async () => {
    const { input, onSearch } = renderSearch();
    await screen.findByRole("listbox");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input).toHaveAttribute("aria-expanded", "false");
    const form = input.closest("form")!;
    expect(form).toHaveAttribute("action", "/factchecks");
    const hidden = Object.fromEntries(
      [...form.querySelectorAll<HTMLInputElement>("input[type=hidden]")].map((i) => [
        i.name,
        i.value,
      ])
    );
    expect(hidden).toEqual({ source: "TF1 Info", verdict: "faux", directOnly: "1" });
    fireEvent.submit(form);
    expect(onSearch).toHaveBeenCalledWith("bardella");
    expect(push).not.toHaveBeenCalled();
  });

  it("ne lance pas de requête sous deux caractères et le bouton garde la recherche libre", () => {
    const onSearch = vi.fn();
    render(<FactChecksSearchInput id="court" value="a" filters={filters} onSearch={onSearch} />);
    fireEvent.focus(screen.getByRole("combobox"));
    fireEvent.click(screen.getByRole("button", { name: "Rechercher" }));
    expect(onSearch).toHaveBeenCalledWith("a");
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([429, 500])("une erreur %i laisse la recherche libre disponible", async (status) => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, status } as Response);
    const { input, onSearch } = renderSearch();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(input).toHaveAttribute("aria-expanded", "false");
    fireEvent.submit(input.closest("form")!);
    expect(onSearch).toHaveBeenCalledWith("bardella");
  });

  it("annonce l'absence de suggestion", async () => {
    vi.mocked(fetch).mockResolvedValue(response({ people: [], factChecks: [] }) as Response);
    renderSearch();
    expect(
      await screen.findByText("Aucune suggestion. Validez pour rechercher dans les résultats.")
    ).toBeInTheDocument();
  });
});
