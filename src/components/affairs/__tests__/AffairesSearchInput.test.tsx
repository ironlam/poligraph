import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AffairesBandeauFilterForm, AffairesSearchInput } from "../AffairesSearchInput";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("next/form", () => ({
  default: (props: React.ComponentProps<"form">) => <form {...props} />,
}));

const suggestions = {
  people: [{ slug: "manuel-bompard", fullName: "Manuel Bompard" }],
  affairs: [
    {
      slug: "bompard-perquisition",
      title: "Perquisition au siège de LFI",
      fullName: "Manuel Bompard",
      situation: "Condamnation définitive",
    },
  ],
  dossiers: [{ slug: "perquisition-lfi", title: "Perquisition de 2018" }],
};
const response = (data = suggestions) => ({ ok: true, json: async () => data });
const filters = {
  mode: "mise-en-cause",
  parti: "la-france-insoumise",
  certainty: "ETABLI",
  sort: "date",
  page: "3",
};

function renderSearch() {
  const onSearch = vi.fn();
  render(<AffairesSearchInput id="affaires-test" value="" filters={filters} onSearch={onSearch} />);
  const input = screen.getByRole("combobox", { name: "Recherche" });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "bompard" } });
  return { input, onSearch };
}

describe("Suggestions des affaires", () => {
  beforeEach(() => {
    push.mockReset();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response()));
  });

  it("propose les trois familles, conserve les filtres pour une personne et ouvre les fiches par leurs liens", async () => {
    const { input } = renderSearch();
    await screen.findByRole("group", { name: "Dossiers communs" });
    expect(screen.getAllByRole("option")).toHaveLength(3);
    const person = screen.getByRole("link", { name: /Manuel Bompard Voir ses affaires/ });
    const url = new URL(person.getAttribute("href")!, "https://poligraph.fr");
    expect(url.pathname).toBe("/affaires");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      personne: "manuel-bompard",
      mode: "mise-en-cause",
      parti: filters.parti,
      certainty: "ETABLI",
      sort: "date",
    });
    expect(screen.getByRole("link", { name: /Perquisition au siège/ })).toHaveAttribute(
      "href",
      "/affaires/bompard-perquisition"
    );
    expect(screen.getByRole("link", { name: /Perquisition de 2018/ })).toHaveAttribute(
      "href",
      "/affaires/dossiers/perquisition-lfi"
    );
    expect(screen.getByText(/Toute personne est présumée innocente/)).toBeVisible();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/affaires/bompard-perquisition");
  });

  it("ne lance pas de requête sans focus ou sous deux caractères et garde la saisie libre", async () => {
    const onSearch = vi.fn();
    render(<AffairesSearchInput id="court" value="a" filters={filters} onSearch={onSearch} />);
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.focus(screen.getByRole("combobox"));
    fireEvent.submit(screen.getByRole("button", { name: "Rechercher" }).closest("form")!);
    expect(onSearch).toHaveBeenCalledWith("a");
    expect(push).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("ignore les réponses dépassées même si le serveur ne respecte pas AbortSignal", async () => {
    let resolveOld!: (value: ReturnType<typeof response>) => void;
    vi.mocked(fetch).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve as typeof resolveOld;
        })
    );
    const { input, onSearch } = renderSearch();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    fireEvent.change(input, { target: { value: "inconnu" } });
    vi.mocked(fetch).mockResolvedValue(
      response({ people: [], affairs: [], dossiers: [] }) as Response
    );
    resolveOld(response());
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(input).toHaveAttribute("aria-expanded", "false");
    fireEvent.submit(input.closest("form")!);
    expect(onSearch).toHaveBeenCalledWith("inconnu");
    expect(push).not.toHaveBeenCalled();
  });

  it("Échap ferme les suggestions puis Entrée laisse la recherche libre", async () => {
    const { input, onSearch } = renderSearch();
    await screen.findByRole("listbox");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input.getAttribute("aria-activedescendant")).toBeTruthy();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input).toHaveAttribute("aria-expanded", "false");
    expect(input).not.toHaveAttribute("aria-activedescendant");
    fireEvent.submit(input.closest("form")!);
    expect(onSearch).toHaveBeenCalledWith("bompard");
    expect(push).not.toHaveBeenCalled();
  });

  it.each([429, 500])("une erreur %i ne bloque pas la recherche", async (status) => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, status } as Response);
    const { input, onSearch } = renderSearch();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(input).toHaveAttribute("aria-expanded", "false");
    fireEvent.submit(input.closest("form")!);
    expect(onSearch).toHaveBeenCalledWith("bompard");
  });

  it("prend en compte les filtres du bandeau avant la soumission et reste un formulaire GET", async () => {
    render(
      <AffairesBandeauFilterForm
        action="/affaires"
        idPrefix="banner"
        searchPlaceholder="Nom"
        selects={[
          {
            name: "parti",
            label: "Parti",
            options: [
              { value: "", label: "Tous" },
              { value: "lfi", label: "LFI" },
            ],
          },
        ]}
      />
    );
    fireEvent.change(screen.getByLabelText("Parti"), { target: { value: "lfi" } });
    const input = screen.getByRole("combobox", { name: "Recherche" });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "bompard" } });
    await screen.findByRole("option", { name: /Manuel Bompard Voir ses affaires/ });
    const request = new URL(vi.mocked(fetch).mock.calls[0]![0] as string, "https://poligraph.fr");
    expect(request.searchParams.get("parti")).toBe("lfi");
    expect(screen.getByRole("search")).toHaveAttribute("action", "/affaires");
  });
});
