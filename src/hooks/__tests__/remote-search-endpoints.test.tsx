import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

import { CommuneLookup } from "@/app/elections/senatoriales-2026/_components/CommuneLookup";
import { WatchlistSearch } from "@/app/mon-observatoire/WatchlistSearch";
import { CommuneSearch } from "@/components/elections/municipales/CommuneSearch";
import { PoliticianFilterAutocomplete } from "@/components/factchecks/PoliticianFilterAutocomplete";
import { PostalCodeSearch } from "@/components/politicians/PostalCodeSearch";
import { SearchAutocomplete } from "@/components/politicians/SearchAutocomplete";
import { CommandPalette } from "@/components/search/CommandPalette";
import { SearchSuggestionsInput } from "@/components/search/SearchSuggestionsInput";

/**
 * Each search keeps its own endpoint: a section must never receive the results of another.
 * `CommuneRecherche` asserts its own in `CommuneRecherche.test.tsx`.
 */

vi.mock("@/components/search/CommandPaletteProvider", () => ({
  useCommandPalette: () => ({ isOpen: true, hasBack: false, close: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@/components/search/popular-index", () => ({
  isPopularIndexReady: () => false,
  loadPopularIndex: async () => false,
  searchPopular: () => [],
}));
vi.mock("@/components/search/log-search", () => ({
  logSearch: vi.fn(),
  clickedResult: () => ({}),
}));

type Pending = {
  url: string;
  signal: AbortSignal | undefined;
  respond: (body: unknown, ok?: boolean) => void;
};

let pending: Pending[] = [];
/** Answers given at once to a URL containing the key; any other request waits for the test. */
let routes: Record<string, unknown> = {};

const urls = () => pending.map((p) => p.url);

beforeEach(() => {
  vi.useFakeTimers();
  pending = [];
  routes = {};
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      return new Promise((resolve, reject) => {
        const answer = (body: unknown, ok = true) =>
          resolve({ ok, status: ok ? 200 : 429, json: async () => body });
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("The operation was aborted.", "AbortError"))
        );
        pending.push({ url, signal: init?.signal ?? undefined, respond: answer });
        const route = Object.keys(routes).find((key) => url.includes(key));
        if (route) answer(routes[route]);
      });
    })
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const flush = (ms = 300) => act(() => vi.advanceTimersByTimeAsync(ms));

async function typeIn(input: HTMLElement, value: string) {
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  await flush();
}

const politician = {
  id: "p1",
  fullName: "Jeanne Dupont",
  slug: "jeanne-dupont",
  photoUrl: null,
  party: null,
  partyColor: null,
  mandate: null,
};

describe("endpoint de chaque recherche", () => {
  it("CommuneSearch interroge les communes de son scrutin, avec ses filtres", async () => {
    render(<CommuneSearch basePath="/elections/municipales-2020" departmentFilter="69" />);
    await typeIn(screen.getByRole("combobox"), "Lyon");
    fireEvent.click(screen.getByRole("button", { name: "Résultats disponibles" }));
    await flush();

    expect(urls()).toEqual([
      "/api/elections/municipales-2020/communes?q=Lyon&dept=69",
      "/api/elections/municipales-2020/communes?q=Lyon&dept=69&resultats=1",
    ]);
    expect(pending[0]!.signal?.aborted).toBe(true);
  });

  it("SearchSuggestionsInput interroge l'endpoint reçu, avec ou sans paramètre déjà présent", async () => {
    const props = {
      id: "s",
      placeholder: "Chercher",
      inputClassName: "",
      mapSuggestions: () => [],
    };
    const { unmount } = render(<SearchSuggestionsInput {...props} endpoint="/api/search/votes" />);
    await typeIn(screen.getByRole("combobox"), " budget ");
    unmount();
    render(<SearchSuggestionsInput {...props} endpoint="/api/search/affaires?scope=titres" />);
    await typeIn(screen.getByRole("combobox"), "emplois");

    expect(urls()).toEqual([
      "/api/search/votes?q=budget",
      "/api/search/affaires?scope=titres&q=emplois",
    ]);
  });

  it("PoliticianFilterAutocomplete interroge la recherche de responsables politiques", async () => {
    routes = { "/api/search/politicians": [politician] };
    render(<PoliticianFilterAutocomplete onSelect={vi.fn()} />);
    await typeIn(screen.getByRole("combobox"), "dupont");

    expect(urls()).toEqual(["/api/search/politicians?q=dupont"]);
    expect(screen.getByRole("option", { name: /Jeanne Dupont/ })).toBeInTheDocument();
  });

  it("PoliticianFilterAutocomplete ignore le corps d'une réponse en erreur", async () => {
    render(<PoliticianFilterAutocomplete onSelect={vi.fn()} />);
    await typeIn(screen.getByRole("combobox"), "dupont");
    await act(async () => pending[0]!.respond({ error: "Trop de requêtes" }, false));

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("SearchAutocomplete interroge la recherche de responsables politiques", async () => {
    routes = { "/api/search/politicians": [politician] };
    render(<SearchAutocomplete />);
    await typeIn(screen.getByRole("searchbox"), "dupont");

    expect(urls()).toEqual(["/api/search/politicians?q=dupont"]);
    expect(screen.getByRole("option", { name: /Jeanne Dupont/ })).toBeInTheDocument();
  });

  it("WatchlistSearch interroge la recherche de suivi", async () => {
    render(<WatchlistSearch />);
    await typeIn(screen.getByRole("textbox"), " dupont ");

    expect(urls()).toEqual(["/api/search/watchlist?q=dupont"]);
  });

  it("CommandPalette interroge la recherche globale", async () => {
    render(<CommandPalette />);
    await typeIn(screen.getByRole("combobox"), "dupont");

    expect(urls()).toEqual(["/api/search/global?q=dupont&limit=3"]);
  });

  it("PostalCodeSearch résout le code postal, puis interroge les élus de la commune", async () => {
    routes = {
      "geo.api.gouv.fr": [
        { nom: "Carcassonne", code: "11069", codeDepartement: "11", population: 1 },
      ],
    };
    render(<PostalCodeSearch />);
    fireEvent.change(screen.getByLabelText("Code postal"), { target: { value: "11000" } });
    fireEvent.click(screen.getByRole("button", { name: "Rechercher par code postal" }));
    await flush(0);

    expect(urls()).toEqual([
      "https://geo.api.gouv.fr/communes?codePostal=11000&fields=nom,code,codeDepartement,population",
      "/api/deputies/by-commune?inseeCode=11069",
    ]);
  });

  it("CommuneLookup interroge le code postal, puis la commune choisie", async () => {
    routes = {
      "cp=33430": {
        communes: [
          { id: "33036", name: "Bazas", departmentCode: "33", departmentName: "Gironde" },
          { id: "33046", name: "Bernos-Beaulac", departmentCode: "33", departmentName: "Gironde" },
        ],
      },
    };
    render(<CommuneLookup phase="before" />);
    fireEvent.change(screen.getByLabelText("Code postal"), { target: { value: "33430" } });
    fireEvent.click(screen.getByRole("button", { name: "Voir" }));
    await flush(0);
    fireEvent.click(screen.getByRole("button", { name: "Bazas" }));
    await flush(0);

    expect(urls()).toEqual([
      "/api/elections/senatoriales-2026/commune?cp=33430",
      "/api/elections/senatoriales-2026/commune?insee=33036",
    ]);
  });
});

describe("réponse arrivée en retard", () => {
  it("CommandPalette garde son indicateur de chargement quand une frappe en annule une autre", async () => {
    render(<CommandPalette />);
    const input = screen.getByRole("combobox");
    await typeIn(input, "Mar");
    await typeIn(input, "Marseille");

    expect(pending[0]!.signal?.aborted).toBe(true);
    // The spinner belongs to the request still pending, not to the cancelled one.
    expect(document.querySelector(".animate-spin")).not.toBeNull();
  });

  it("CommandPalette n'affiche pas une réponse encore en décodage à la frappe suivante", async () => {
    const answer = (label: string) => ({
      politicians: [],
      parties: [],
      affairs: [],
      scrutins: [],
      factchecks: [],
      dossiers: [],
      communes: [],
      shortcuts: [{ label, href: `/${label}` }],
    });
    let releaseOutdated = () => {};
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockImplementationOnce(async () => ({
          ok: true,
          json: () =>
            new Promise((resolve) => {
              releaseOutdated = () => resolve(answer("dépassée"));
            }),
        }))
        .mockImplementationOnce(async () => ({ ok: true, json: async () => answer("attendue") }))
    );
    render(<CommandPalette />);
    const input = screen.getByRole("combobox");
    await typeIn(input, "Mar");
    await typeIn(input, "Marseille");
    expect(screen.getByText("attendue")).toBeInTheDocument();

    await act(async () => releaseOutdated());

    expect(screen.getByText("attendue")).toBeInTheDocument();
    expect(screen.queryByText("dépassée")).not.toBeInTheDocument();
  });

  it("PostalCodeSearch ignore la réponse d'une recherche remplacée", async () => {
    render(<PostalCodeSearch />);
    const input = screen.getByLabelText("Code postal");
    fireEvent.change(input, { target: { value: "11000" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await flush(0);
    fireEvent.change(input, { target: { value: "29000" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await flush(0);
    expect(urls().map((url) => url.match(/codePostal=(\d+)/)?.[1])).toEqual(["11000", "29000"]);
    expect(pending[0]!.signal?.aborted).toBe(true);

    await act(async () => pending[1]!.respond([]));
    await act(async () =>
      pending[0]!.respond([
        { nom: "Carcassonne", code: "11069", codeDepartement: "11", population: 1 },
        { nom: "Cazilhac", code: "11088", codeDepartement: "11", population: 1 },
      ])
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Code postal non trouvé");
    expect(screen.queryByText("Carcassonne")).not.toBeInTheDocument();
  });
});
