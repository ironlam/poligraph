import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HubCandidacy } from "@/lib/data/hub";
import { CandidacyCard, CandidacyFieldBrowser } from "../CandidacyFieldBrowser";

const PATH = "/elections/presidentielle-2027/candidats";

/** The browser reads the address itself, once mounted. */
function setAddress(search: string) {
  window.history.replaceState(null, "", search ? `${PATH}?${search}` : PATH);
}

vi.mock("next/navigation", () => ({
  usePathname: () => "/elections/presidentielle-2027/candidats",
}));

function candidacy(over: Partial<HubCandidacy> = {}): HubCandidacy {
  return {
    id: "c1",
    candidateName: "Alix Dupont",
    politicianSlug: "alix-dupont",
    photoUrl: null,
    blobPhotoUrl: null,
    status: "PRESSENTI",
    sourceUrl: "https://example.org/source",
    sourceLabel: "Le Monde",
    partyLabel: "Parti Test",
    partyColor: "#ff0000",
    partyShortName: "PT",
    partyLogoUrl: null,
    measureCount: 0,
    themesCoveredCount: 0,
    programmeAbsence: "aucun_programme",
    ...over,
  };
}

describe("annuaire présidentiel", () => {
  beforeEach(() => {
    setAddress("");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("sépare la liste officielle des autres candidatures dès qu'elle est publiée", () => {
    render(
      <CandidacyFieldBrowser
        candidacies={[
          candidacy({ id: "a", candidateName: "Alix Dupont", status: "OFFICIAL" }),
          candidacy({ id: "b", candidateName: "Bea Martin", status: "DECLARE" }),
          candidacy({ id: "c", candidateName: "Cyril Petit", status: "RETIRE" }),
        ]}
      />
    );
    const official = screen.getByRole("region", {
      name: /Liste officielle du Conseil constitutionnel \(1\)/,
    });
    const others = screen.getByRole("region", { name: /Hors de la liste officielle \(2\)/ });
    expect(official).toHaveTextContent("Alix Dupont");
    expect(official).not.toHaveTextContent("Bea Martin");
    expect(others).toHaveTextContent("Bea Martin");
    expect(others).toHaveTextContent("Cyril Petit");
  });

  it("garde une seule liste tant qu'aucune candidature n'est officielle, ou sous un filtre de statut", () => {
    const field = [
      candidacy({ id: "a", candidateName: "Alix Dupont", status: "DECLARE" }),
      candidacy({ id: "b", candidateName: "Bea Martin", status: "PRESSENTI" }),
    ];
    const { unmount } = render(<CandidacyFieldBrowser candidacies={field} />);
    expect(screen.queryByRole("region")).toBeNull();
    unmount();

    setAddress("statut=officielles");
    render(
      <CandidacyFieldBrowser
        candidacies={[
          ...field,
          candidacy({ id: "c", candidateName: "Cyril Petit", status: "OFFICIAL" }),
        ]}
      />
    );
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.getByText("Cyril Petit")).toBeInTheDocument();
  });

  it("donne à chaque carte une destination interne unique et aucune action externe", () => {
    render(<CandidacyCard candidacy={candidacy()} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/candidats/alix-dupont"
    );
    expect(links[0]).toHaveTextContent("Alix Dupont");
  });

  it("rend le portrait et donne de l'importance au parti", () => {
    const { container } = render(
      <CandidacyCard
        candidacy={candidacy({
          photoUrl: "https://upload.wikimedia.org/photo.jpg",
          partyLogoUrl: "https://upload.wikimedia.org/logo.svg",
        })}
      />
    );
    expect(screen.getByAltText("Alix Dupont").parentElement?.parentElement).toHaveAttribute(
      "aria-hidden",
      "true"
    );
    expect(screen.getByText("Parti Test")).toBeInTheDocument();
    expect(container.querySelector('img[alt=""]')).not.toBeNull();
  });

  it("rend le fallback du portrait", () => {
    const { container } = render(<CandidacyCard candidacy={candidacy()} />);
    expect(container).toHaveTextContent("AD");
    expect(screen.getByText("Parti Test")).toBeInTheDocument();
  });

  it("remplace un logo de parti inaccessible par ses initiales", () => {
    const { container } = render(
      <CandidacyCard
        candidacy={candidacy({ partyLogoUrl: "https://example.org/logo-inaccessible.svg" })}
      />
    );

    fireEvent.error(container.querySelector('img[alt=""]')!);
    expect(screen.getByText("PT")).toBeInTheDocument();
  });

  it("distingue zéro proposition, programme identifié et propositions publiées", () => {
    render(
      <ul>
        <CandidacyCard candidacy={candidacy({ id: "a", candidateName: "Sans programme" })} />
        <CandidacyCard
          candidacy={candidacy({
            id: "b",
            candidateName: "Programme identifié",
            programmeAbsence: "non_depouille",
          })}
        />
        <CandidacyCard
          candidacy={candidacy({
            id: "c",
            candidateName: "Propositions publiées",
            measureCount: 8,
            themesCoveredCount: 3,
            programmeAbsence: null,
          })}
        />
      </ul>
    );
    expect(screen.getByText("Programme non trouvé ou pas encore traité")).toBeInTheDocument();
    expect(screen.getByText("Programme repéré, traitement en cours")).toBeInTheDocument();
    expect(screen.getByText("8 mesures · 3 thèmes")).toBeInTheDocument();
  });

  it("sépare visuellement statut public et contenu disponible", () => {
    render(
      <CandidacyFieldBrowser
        candidacies={[
          candidacy({ id: "a", status: "DECLARE", measureCount: 0 }),
          candidacy({ id: "b", status: "RETIRE", measureCount: 2 }),
        ]}
      />
    );
    expect(screen.getByRole("group", { name: "Statut public" })).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", {
        name: "Avec des propositions publiées",
      })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Candidatures annoncées (1)" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Retirées ou non retenues (1)" })
    ).toBeInTheDocument();
  });

  it("présente les statuts en grille sur mobile au lieu de les tronquer horizontalement", () => {
    const { container } = render(
      <CandidacyFieldBrowser candidacies={[candidacy({ status: "DECLARE" })]} />
    );

    expect(container.querySelector(".grid.grid-cols-2.sm\\:flex")).not.toBeNull();
    expect(screen.getByRole("button", { name: /Candidatures officielles/ })).toHaveClass(
      "w-full",
      "leading-tight"
    );
  });

  it("filtre le contenu sans changer le sens des compteurs de statut", () => {
    render(
      <CandidacyFieldBrowser
        candidacies={[
          candidacy({ id: "a", candidateName: "Sans proposition", status: "DECLARE" }),
          candidacy({
            id: "b",
            candidateName: "Avec proposition",
            status: "RETIRE",
            measureCount: 2,
          }),
        ]}
      />
    );
    const checkbox = screen.getByRole("checkbox");
    fireEvent.click(checkbox);
    expect(screen.getByRole("button", { name: "Candidatures annoncées (1)" })).toBeInTheDocument();
  });

  it("préserve les noms et partis longs sans tronquer le texte", () => {
    const { container } = render(
      <CandidacyCard
        candidacy={candidacy({
          candidateName: "Anne-Charlotte de la Très Longue Circonscription",
          partyLabel: "Rassemblement démocratique écologique et social pour les territoires",
        })}
      />
    );
    expect(
      screen.getByText("Anne-Charlotte de la Très Longue Circonscription").className
    ).toContain("break-words");
    expect(container).toHaveTextContent("Rassemblement démocratique écologique et social");
  });

  it("annule la synchronisation différée quand un statut est sélectionné", () => {
    vi.useFakeTimers();
    const replaceState = vi.spyOn(window.history, "replaceState");
    render(<CandidacyFieldBrowser candidacies={[candidacy()]} />);

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Alix" } });
    fireEvent.click(screen.getByRole("button", { name: "Personnalités pressenties (1)" }));
    act(() => vi.advanceTimersByTime(250));

    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/elections/presidentielle-2027/candidats?statut=pressenties&q=Alix"
    );
  });

  it("synchronise la dernière saisie après le délai", () => {
    vi.useFakeTimers();
    const replaceState = vi.spyOn(window.history, "replaceState");
    render(<CandidacyFieldBrowser candidacies={[candidacy()]} />);

    const searchbox = screen.getByRole("searchbox");
    fireEvent.change(searchbox, { target: { value: "Ali" } });
    fireEvent.change(searchbox, { target: { value: "Alix" } });
    act(() => vi.advanceTimersByTime(249));
    expect(replaceState).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/elections/presidentielle-2027/candidats?q=Alix"
    );
  });

  it("annule la synchronisation différée quand le filtre de propositions change", () => {
    vi.useFakeTimers();
    const replaceState = vi.spyOn(window.history, "replaceState");
    render(<CandidacyFieldBrowser candidacies={[candidacy()]} />);

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Alix" } });
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Avec des propositions publiées",
      })
    );
    act(() => vi.advanceTimersByTime(250));

    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/elections/presidentielle-2027/candidats?q=Alix&propositions=publiees"
    );
  });

  it("annule la synchronisation différée avant d'ouvrir une fiche candidate", () => {
    vi.useFakeTimers();
    const replaceState = vi.spyOn(window.history, "replaceState");
    render(<CandidacyFieldBrowser candidacies={[candidacy()]} />);

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Alix" } });
    const link = screen.getByRole("link", { name: /Alix Dupont/ });
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    act(() => vi.advanceTimersByTime(250));

    expect(replaceState).not.toHaveBeenCalled();
  });

  it("annonce le nombre de résultats et permet de réinitialiser les filtres", () => {
    render(
      <CandidacyFieldBrowser
        candidacies={[
          candidacy({ id: "a", candidateName: "Alix Dupont" }),
          candidacy({ id: "b", candidateName: "Béatrice Martin" }),
        ]}
      />
    );

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Béatrice" } });
    expect(screen.getByText("1 personnalité affichée")).toHaveAttribute("aria-live", "polite");
    fireEvent.click(screen.getByRole("button", { name: "Réinitialiser les filtres" }));
    expect(screen.getByText("2 personnalités affichées")).toBeInTheDocument();
  });
});

describe("annuaire présidentiel : filtres repliés sur mobile", () => {
  beforeEach(() => {
    setAddress("");
  });

  it("replie les statuts derrière un bouton qui dit s'il est ouvert", () => {
    render(<CandidacyFieldBrowser candidacies={[candidacy()]} />);

    const toggle = screen.getByRole("button", { name: "Filtrer" });
    const filters = document.getElementById("candidacy-filters")!;
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(filters.className).toContain("max-sm:hidden");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(filters.className).not.toContain("max-sm:hidden");
  });

  it("compte les filtres actifs sur le bouton, recherche exclue", () => {
    setAddress("statut=pressenties&propositions=publiees&q=alix");
    render(<CandidacyFieldBrowser candidacies={[candidacy()]} />);

    expect(screen.getByRole("button", { name: "Filtrer (2)" })).toBeInTheDocument();
  });
});

describe("annuaire présidentiel : ordre", () => {
  const field = [
    candidacy({ id: "a", candidateName: "Alix Dupont", lastMeasurePublishedAt: null }),
    candidacy({
      id: "b",
      candidateName: "Bao Martin",
      politicianSlug: "bao-martin",
      lastMeasurePublishedAt: new Date("2026-11-01"),
    }),
    candidacy({
      id: "c",
      candidateName: "Chloé Petit",
      politicianSlug: "chloe-petit",
      lastMeasurePublishedAt: new Date("2026-11-17"),
    }),
  ];
  const names = () =>
    screen
      .getAllByRole("link")
      .map((link) => link.textContent ?? "")
      .map((text) => ["Alix Dupont", "Bao Martin", "Chloé Petit"].find((n) => text.includes(n)))
      .filter(Boolean);

  beforeEach(() => {
    setAddress("");
  });

  it("garde l'ordre reçu par défaut et nomme Poligraph dans le tri par mesures", () => {
    render(<CandidacyFieldBrowser candidacies={field} />);

    expect(names()).toEqual(["Alix Dupont", "Bao Martin", "Chloé Petit"]);
    const select = screen.getByRole("combobox", { name: "Trier les candidatures" });
    expect([...select.querySelectorAll("option")].map((o) => o.textContent)).toEqual([
      "Ordre alphabétique",
      "Dernières mises à jour",
      "Mesures publiées par Poligraph",
    ]);
    expect(screen.queryByText(/ne dit rien de l'ampleur/)).toBeNull();
  });

  it("trie par mesures publiées en disant que le compte est celui de Poligraph", () => {
    render(
      <CandidacyFieldBrowser
        candidacies={[
          candidacy({ id: "a", candidateName: "Alix Dupont", measureCount: 2 }),
          candidacy({ id: "b", candidateName: "Bao Martin", measureCount: 40 }),
          candidacy({ id: "c", candidateName: "Chloé Petit", measureCount: 40 }),
        ]}
      />
    );

    fireEvent.change(screen.getByRole("combobox", { name: "Trier les candidatures" }), {
      target: { value: "mesures" },
    });

    // Equal counts keep the alphabetical order they arrived in.
    expect(names()).toEqual(["Bao Martin", "Chloé Petit", "Alix Dupont"]);
    expect(
      screen.getByText(/nombre de mesures que Poligraph a publiées.*ne dit rien de l'ampleur/)
    ).toBeInTheDocument();
  });

  it("remonte les dernières publications, les candidatures sans mesure en fin de liste", () => {
    render(<CandidacyFieldBrowser candidacies={field} />);

    fireEvent.change(screen.getByRole("combobox", { name: "Trier les candidatures" }), {
      target: { value: "recentes" },
    });

    expect(names()).toEqual(["Chloé Petit", "Bao Martin", "Alix Dupont"]);
    expect(window.location.search).toBe("?tri=recentes");
  });

  it("garde l'ordre choisi quand un filtre réécrit l'adresse", () => {
    render(<CandidacyFieldBrowser candidacies={field} />);
    fireEvent.change(screen.getByRole("combobox", { name: "Trier les candidatures" }), {
      target: { value: "recentes" },
    });

    fireEvent.click(screen.getByRole("checkbox", { name: /propositions publiées/i }));

    expect(new URLSearchParams(window.location.search).get("tri")).toBe("recentes");
  });
});

describe("annuaire présidentiel : adresse lue après le montage", () => {
  beforeEach(() => {
    setAddress("");
  });

  // The page is statically rendered: the served HTML must hold every candidacy, whatever filter
  // a shared address carries. Effects do not run on the server, so the address cannot narrow it.
  it("rend toute la liste côté serveur, même sous une adresse filtrée", async () => {
    setAddress("q=zzz&statut=officielles");
    const { renderToString } = await import("react-dom/server");
    const html = renderToString(
      <CandidacyFieldBrowser
        candidacies={[
          candidacy({ id: "a", candidateName: "Alix Dupont" }),
          candidacy({ id: "b", candidateName: "Bea Martin", politicianSlug: "bea-martin" }),
        ]}
      />
    );
    expect(html).toContain("Alix Dupont");
    expect(html).toContain("Bea Martin");
  });

  it("applique les filtres de l'adresse une fois monté, et les suit au retour arrière", () => {
    setAddress("q=bea");
    render(
      <CandidacyFieldBrowser
        candidacies={[
          candidacy({ id: "a", candidateName: "Alix Dupont" }),
          candidacy({ id: "b", candidateName: "Bea Martin", politicianSlug: "bea-martin" }),
        ]}
      />
    );
    expect(screen.getByRole("searchbox")).toHaveValue("bea");
    expect(screen.getByText("1 personnalité affichée")).toBeInTheDocument();

    act(() => {
      setAddress("");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(screen.getByText("2 personnalités affichées")).toBeInTheDocument();
  });
});
