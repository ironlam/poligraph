import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TerritoireSearch } from "../TerritoireSearch";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const suggestions = {
  communes: [
    {
      code: "97422",
      name: "Saint-Pierre",
      postalCodes: ["97410"],
      departmentCode: "974",
      departmentName: "La Réunion",
      href: "/territoires/communes/saint-pierre-97422",
    },
    {
      code: "75056",
      name: "Paris",
      postalCodes: ["75001", "75002", "75003", "75004"],
      departmentCode: "75",
      departmentName: "Paris",
      href: "/territoires/communes/paris-75056",
    },
  ],
  departements: [
    {
      code: "42",
      name: "Loire",
      regionName: "Auvergne-Rhône-Alpes",
      href: "/territoires/departements/loire",
    },
  ],
  regions: [
    { code: "52", name: "Pays de la Loire", href: "/territoires/regions/pays-de-la-loire" },
  ],
};

function type(value: string) {
  const input = screen.getByRole("combobox", { name: "Rechercher un territoire" });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  return input;
}

describe("recherche de territoire avec suggestions", () => {
  beforeEach(() => {
    push.mockReset();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => suggestions }));
  });

  it("propose communes, départements et régions vers leur page, homonymes distingués par leurs codes", async () => {
    render(<TerritoireSearch />);
    const input = type("saint");

    const communes = await screen.findByRole("group", { name: "Communes" });
    expect(fetch).toHaveBeenCalledWith(
      "/api/search/territoires?q=saint",
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    expect(within(communes).getByRole("link", { name: /Saint-Pierre/ })).toHaveTextContent(
      "La Réunion (974) · code postal 97410 · code INSEE 97422"
    );
    expect(within(communes).getByRole("link", { name: /^Paris/ })).toHaveTextContent(
      "Paris (75) · codes postaux 75001, 75002 et 2 autres · code INSEE 75056"
    );
    expect(screen.getByRole("link", { name: /Loire Département 42/ })).toHaveAttribute(
      "href",
      "/territoires/departements/loire"
    );
    expect(screen.getByRole("link", { name: /Pays de la Loire/ })).toHaveTextContent(
      "Région, code 52"
    );

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/territoires/communes/saint-pierre-97422");
  });

  it("garde la recherche libre vers la page de résultats, sous le nom q, et son aide", async () => {
    render(<TerritoireSearch defaultValue="brest" />);
    const input = screen.getByRole("combobox", { name: "Rechercher un territoire" });
    const form = input.closest("form")!;

    expect(form).toHaveAttribute("action", "/territoires/recherche");
    expect(form).toHaveAttribute("method", "get");
    expect(input).toHaveAttribute("name", "q");
    expect(input).toBeRequired();
    expect(input).toHaveAccessibleDescription("Commune, code postal, département ou région.");
    expect(new FormData(form).get("q")).toBe("brest");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("ferme la liste par Échap et n'interroge pas sous deux caractères", async () => {
    render(<TerritoireSearch />);
    type("s");
    await new Promise((r) => setTimeout(r, 300));
    expect(fetch).not.toHaveBeenCalled();

    const input = type("saint");
    await screen.findByRole("listbox");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input).toHaveAttribute("aria-expanded", "false");
  });
});
