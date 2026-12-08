import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getDeclarations = vi.fn();
vi.mock("@/lib/data/presidential-hatvp-declarations", () => ({
  getPresidentialHatvpDeclarations: (...args: unknown[]) => getDeclarations(...args),
}));

const alice = {
  candidacyId: "c1",
  name: "Alice Martin",
  slug: "alice-martin",
  partyLabel: "Parti A",
  accentColor: null,
  interests: [
    {
      id: "i24",
      label: "Intérêts et activités",
      year: 2024,
      url: "https://www.hatvp.fr/livraison/dossiers/martin-alice-dia24-depute.pdf",
    },
  ],
  assets: [{ id: "p24", label: "Patrimoine, début de mandat", year: 2024, url: null }],
  pending: [],
  hatvpUrl: "https://www.hatvp.fr/pages_nominatives/martin-alice",
  obligations: [
    {
      label: "membre de l'Assemblée nationale",
      assets: "PREFECTURE",
      assetsLabel: "déclaration de patrimoine consultable en préfecture, non publiée en ligne",
      condition: null,
    },
  ],
};
const bruno = {
  candidacyId: "c2",
  name: "Bruno Zola",
  slug: "bruno-zola",
  partyLabel: null,
  accentColor: null,
  interests: [],
  assets: [],
  pending: [],
  hatvpUrl: null,
  obligations: [],
};
const chloe = {
  candidacyId: "c3",
  name: "Chloé Petit",
  slug: "chloe-petit",
  partyLabel: null,
  accentColor: null,
  interests: [],
  assets: [],
  pending: [
    {
      type: "INTERETS",
      label: "Intérêts et activités",
      depositedAt: new Date("2026-11-23T00:00:00Z"),
    },
  ],
  hatvpUrl: "https://www.hatvp.fr/pages_nominatives/petit-chloe",
  obligations: [],
};

describe("patrimoine et intérêts des candidats", () => {
  beforeEach(() => {
    getDeclarations.mockResolvedValue({
      candidates: [alice, bruno, chloe],
      totals: { candidacies: 3, withDeclaration: 1, declarations: 2 },
      lastUpdatedAt: new Date("2026-10-21T00:00:00Z"),
    });
  });

  it("lie la déclaration d'intérêts au document officiel", async () => {
    const { default: Page } = await import("./page");
    render(await Page());

    const row = screen.getByRole("article", { name: "Alice Martin" });
    expect(within(row).getByRole("link", { name: /Intérêts et activités 2024/ })).toHaveAttribute(
      "href",
      "https://www.hatvp.fr/livraison/dossiers/martin-alice-dia24-depute.pdf"
    );
    expect(within(row).getByRole("link", { name: /Page de Alice Martin/ })).toHaveAttribute(
      "href",
      "https://www.hatvp.fr/pages_nominatives/martin-alice"
    );
  });

  it("signale la déclaration de patrimoine d'un parlementaire sans aucun lien vers elle", async () => {
    const { default: Page } = await import("./page");
    render(await Page());

    const row = screen.getByRole("article", { name: "Alice Martin" });
    expect(within(row).getByText("Patrimoine, début de mandat 2024")).toBeInTheDocument();
    expect(within(row).getByText("document non publié en ligne")).toBeInTheDocument();
    expect(within(row).queryByRole("link", { name: /Patrimoine/ })).toBeNull();
    expect(within(row).getByText(/consultable en préfecture, non publiée en ligne/)).toBeTruthy();
    // The rule is stated once, above the list, with its legal basis.
    expect(screen.getByText(/code électoral, article LO 135-2/)).toBeInTheDocument();
  });

  it("explique une absence par la règle de publication de la HATVP, sans republier 2022", async () => {
    const { default: Page } = await import("./page");
    const { container } = render(await Page());

    expect(screen.getByText(/décrit le site de la HATVP, pas la personne/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Source : HATVP sur data.gouv.fr" })).toHaveAttribute(
      "href",
      "https://www.data.gouv.fr/datasets/declarations-des-candidats-a-lelection-presidentielle-2022"
    );
    // The 2022 declarations of candidates who were not elected are no longer public.
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href") ?? "");
    expect(hrefs.filter((href) => /2022/.test(href) && !href.includes("data.gouv.fr"))).toEqual([]);
  });

  it("garde la candidature sans déclaration, avec la même structure", async () => {
    const { default: Page } = await import("./page");
    render(await Page());

    const row = screen.getByRole("article", { name: "Bruno Zola" });
    expect(
      within(row).getByText("Aucune déclaration en ligne sur le site de la HATVP à ce jour.")
    ).toBeInTheDocument();
    for (const name of ["Alice Martin", "Bruno Zola", "Chloé Petit"]) {
      const article = screen.getByRole("article", { name });
      expect(within(article).getByText("Déclarations à la HATVP")).toBeInTheDocument();
      expect(
        within(article).getByText("Obligations liées aux mandats en cours")
      ).toBeInTheDocument();
    }
  });

  it("reprend un dépôt en attente avec sa date, sans document ni décompte", async () => {
    const { default: Page } = await import("./page");
    render(await Page());

    const row = screen.getByRole("article", { name: "Chloé Petit" });
    expect(within(row).getByText("Intérêts et activités")).toBeInTheDocument();
    expect(
      within(row).getByText("déposée le 23 novembre 2026, publication à venir")
    ).toBeInTheDocument();
    expect(within(row).queryByText(/Aucune déclaration en ligne/)).toBeNull();
    // The only link is the person's page: nothing to open yet.
    expect(
      within(row)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href"))
    ).toEqual([
      "/elections/presidentielle-2027/candidats/chloe-petit",
      "https://www.hatvp.fr/pages_nominatives/petit-chloe",
    ]);
    expect(screen.getByText(/Déposée ne veut pas dire publiée/)).toBeInTheDocument();
    // A pending filing is not a published declaration.
    expect(
      screen.getByRole("heading", { name: "2 déclarations publiées pour 1 candidature sur 3" })
    ).toBeInTheDocument();
  });

  it("reste neutre : ordre reçu, aucun montant, aucun classement", async () => {
    const { default: Page } = await import("./page");
    const { container } = render(await Page());

    expect(screen.getAllByRole("article").map((a) => a.getAttribute("id"))).toEqual([
      "alice-martin",
      "bruno-zola",
      "chloe-petit",
    ]);
    // A numbered list would read as a ranking.
    expect(container.querySelector('section[aria-labelledby="declarations-liste"] ol')).toBeNull();
    expect(container.textContent).not.toMatch(/\d\s?(€|euros|millions?|milliards?)/);
    expect(screen.getByText(/Ni montant ni classement/)).toBeInTheDocument();
  });

  it("donne le calendrier officiel et les chiffres de la page", async () => {
    const { default: Page, generateMetadata } = await import("./page");
    render(await Page());

    expect(screen.getByText(/premier tour du 18 avril 2027/)).toBeInTheDocument();
    expect(screen.getByText(/soit le 3 avril 2027 au plus tard/)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "2 déclarations publiées pour 1 candidature sur 3" })
    ).toBeInTheDocument();

    const metadata = await generateMetadata();
    expect(metadata.title).toBe("Patrimoine et intérêts des candidats à la présidentielle 2027");
    expect(metadata.description).toMatch(/^3 candidatures à la présidentielle 2027/);
    expect(metadata.alternates?.canonical).toBe(
      "/elections/presidentielle-2027/patrimoine-et-interets"
    );
    expect(metadata.robots).toBeUndefined();
  });

  it("décrit un jeu de données dont la HATVP est la source", async () => {
    const { default: Page } = await import("./page");
    const { container } = render(await Page());
    const jsonLd = JSON.parse(
      container.querySelector('script[type="application/ld+json"]')!.textContent!
    );
    expect(jsonLd["@type"]).toBe("Dataset");
    expect(jsonLd.isBasedOn.creator.name).toBe(
      "Haute Autorité pour la transparence de la vie publique"
    );
    // Google valide le Dataset imbriqué comme un Dataset à part entière (erreur GSC du 08/12/2026).
    expect(jsonLd.isBasedOn.description).toBeTruthy();
    expect(jsonLd.isBasedOn.license).toMatch(/licence-ouverte/);
    expect(jsonLd.dateModified).toBe("2026-10-21T00:00:00.000Z");
  });

  it("sort de l'index tant qu'aucune candidature n'est publiée", async () => {
    getDeclarations.mockResolvedValue({
      candidates: [],
      totals: { candidacies: 0, withDeclaration: 0, declarations: 0 },
      lastUpdatedAt: null,
    });
    const { generateMetadata } = await import("./page");
    expect((await generateMetadata()).robots).toEqual({ index: false, follow: true });
  });
});
