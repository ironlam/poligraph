import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getDeclaredAmounts = vi.fn();
vi.mock("@/lib/data/presidential-declared-amounts", () => ({
  getPresidentialDeclaredAmounts: (...args: unknown[]) => getDeclaredAmounts(...args),
}));

type Effect = { nature: string; amountEuros: number | null; period: string };

function measure(id: string, text: string, budgetEffect: Effect | null = null) {
  return {
    id,
    slug: id,
    text,
    theme: "ECONOMIE_BUDGET",
    themeLabel: "Économie et budget",
    sourceUrl: `https://example.org/${id}`,
    sourceKind: "PROGRAMME_CANDIDAT",
    sourcePublishedAt: new Date("2026-03-12T00:00:00Z"),
    budgetEffect,
  };
}

const alice = {
  candidacyId: "c1",
  name: "Alice Martin",
  slug: "alice-martin",
  partyLabel: "Parti A",
  accentColor: null,
  publishedMeasureCount: 40,
  measures: [
    measure("m1", "Investir 12 milliards d'euros par an dans le logement."),
    measure("m2", "Porter le SMIC à 1 700 euros net."),
    measure("m3", "Verser 500 euros à chaque foyer."),
    measure("m4", "Doter le fonds de 2 Md€."),
    measure("m5", "Baisser la taxe de 13 centimes par litre."),
    measure("m6", "Créer une prime de 300 euros."),
  ],
  labelCounts: null,
};
const bruno = {
  candidacyId: "c2",
  name: "Bruno Zola",
  slug: "bruno-zola",
  partyLabel: null,
  accentColor: null,
  publishedMeasureCount: 12,
  measures: [],
  labelCounts: null,
};

describe("montants annoncés par les candidats", () => {
  beforeEach(() => {
    getDeclaredAmounts.mockResolvedValue({
      candidates: [alice, bruno],
      citingMeasureCount: 6,
      lastReviewedAt: new Date("2026-11-30T00:00:00Z"),
    });
  });

  it("liste les mesures par candidature, avec le texte relu et sa source", async () => {
    const { default: Page } = await import("./page");
    const { container } = render(await Page());

    const section = screen.getByRole("article", { name: "Alice Martin" });
    expect(
      within(section).getByText("6 mesures citent un montant en euros, sur 40 mesures publiées.")
    ).toBeInTheDocument();
    // The amount is set apart, and the sentence around it is the published one, word for word.
    expect(within(section).getByText("12 milliards d'euros").tagName).toBe("STRONG");
    expect(container.textContent).toContain(
      "Investir 12 milliards d'euros par an dans le logement."
    );
    // The label stays short and the wording is attached by reference, not copied into the link.
    const link = within(section).getAllByRole("link", {
      name: "Voir la mesure de Alice Martin",
    })[1]!;
    expect(link).toHaveAttribute("href", "/elections/presidentielle-2027/mesures/m2");
    expect(link).toHaveAccessibleDescription("Porter le SMIC à 1 700 euros net.");
    const source = within(section).getAllByRole("link", { name: /lien externe/ })[0]!;
    expect(source).toHaveAttribute("href", "https://example.org/m1");
    expect(source).toHaveAttribute("rel", "nofollow noopener noreferrer");
  });

  it("garde chaque ligne légère : ni icône ni texte recopié dans un attribut", async () => {
    const { default: Page } = await import("./page");
    const { container } = render(await Page());

    const row = container.querySelector("article li")!;
    expect(row.querySelector("svg")).toBeNull();
    const attributes = [...row.querySelectorAll("*")].flatMap((node) =>
      [...node.attributes].map((attribute) => attribute.value)
    );
    expect(attributes.some((value) => value.includes("Investir"))).toBe(false);
  });

  it("replie les mesures au-delà des premières sans les sortir du HTML", async () => {
    const { default: Page } = await import("./page");
    const { container } = render(await Page());

    const folded = container.querySelector("details");
    expect(folded).not.toBeNull();
    expect(folded!.querySelector("summary")?.textContent).toBe("Afficher les 2 autres mesures");
    expect(
      folded!.querySelectorAll('a[href^="/elections/presidentielle-2027/mesures/"]')
    ).toHaveLength(2);
  });

  it("nomme les candidatures dont aucune mesure ne cite de montant", async () => {
    const { default: Page } = await import("./page");
    render(await Page());

    const without = screen.getByRole("region", {
      name: "Programmes publiés sans montant en euros",
    });
    expect(within(without).getByRole("link", { name: "Bruno Zola" })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/candidats/bruno-zola"
    );
    expect(screen.queryByRole("article", { name: "Bruno Zola" })).not.toBeInTheDocument();
  });

  it("dit ce que le décompte ne mesure pas, sans barre ni pourcentage", async () => {
    const { default: Page } = await import("./page");
    const { container } = render(await Page());

    const reading = screen.getByRole("region", { name: "Comment lire cette page" });
    expect(within(reading).getByText(/Ce n'est pas un chiffrage/)).toBeInTheDocument();
    expect(within(reading).getByText(/Ni note ni classement/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\d\s?%/);
    expect(container.querySelector('[role="progressbar"], progress, meter')).toBeNull();
  });

  it("n'affiche aucune étiquette ni décompte tant que rien n'est validé", async () => {
    const { default: Page } = await import("./page");
    const { container } = render(await Page());

    expect(container.textContent).not.toContain("Relues par Poligraph");
    expect(container.textContent).not.toMatch(/annoncée\b/);
  });

  it("affiche l'étiquette validée, son montant et sa durée, puis le décompte par nature", async () => {
    getDeclaredAmounts.mockResolvedValue({
      candidates: [
        {
          ...alice,
          measures: [
            measure("m1", "Investir 12 milliards d'euros par an dans le logement.", {
              nature: "DEPENSE_NOUVELLE",
              amountEuros: 12_000_000_000,
              period: "PAR_AN",
            }),
            measure("m2", "Porter le SMIC à 1 700 euros net.", {
              nature: "MONTANT_DE_REFERENCE",
              amountEuros: null,
              period: "NON_PRECISEE",
            }),
            measure("m4", "Doter le fonds de 2 milliards d'euros.", {
              nature: "DEPENSE_NOUVELLE",
              amountEuros: 2_000_000_000,
              period: "NON_PRECISEE",
            }),
          ],
          labelCounts: [
            { nature: "DEPENSE_NOUVELLE", count: 2 },
            { nature: "MONTANT_DE_REFERENCE", count: 1 },
          ],
        },
      ],
      citingMeasureCount: 3,
      lastReviewedAt: null,
    });
    const { default: Page } = await import("./page");
    const { container } = render(await Page());

    const section = screen.getByRole("article", { name: "Alice Martin" });
    const items = within(section).getAllByRole("listitem");
    expect(within(items[0]!).getByText("Dépense annoncée")).toBeInTheDocument();
    expect(within(items[0]!).getByText("12 Md€ par an")).toBeInTheDocument();
    // A reference figure is not a sum for public accounts: no amount beside its label.
    expect(within(items[1]!).getByText("Montant de référence")).toBeInTheDocument();
    expect(items[1]!.textContent).not.toMatch(/Md€|M€/);
    // No stated duration: the amount stands alone, the page does not guess one.
    expect(within(items[2]!).getByText("2 Md€")).toBeInTheDocument();
    expect(
      within(section).getByText(
        "Relues par Poligraph : 2 dépenses annoncées, 1 montant de référence."
      )
    ).toBeInTheDocument();
    // Counted, never summed: no total in euros anywhere on the page.
    expect(container.textContent).not.toContain("14 Md€");
    expect(container.textContent).not.toMatch(/total/i);
  });

  it("suit l'ordre reçu, celui des noms, et non le nombre de mesures", async () => {
    getDeclaredAmounts.mockResolvedValue({
      candidates: [
        { ...bruno, measures: [measure("m9", "Verser 100 euros.")] },
        { ...alice, name: "Zoé Martin", slug: "zoe-martin" },
      ],
      citingMeasureCount: 7,
      lastReviewedAt: null,
    });
    const { default: Page } = await import("./page");
    render(await Page());

    expect(screen.getAllByRole("article").map((node) => node.getAttribute("id"))).toEqual([
      "bruno-zola",
      "zoe-martin",
    ]);
  });

  it("reste hors de l'index tant qu'aucune mesure ne cite de montant", async () => {
    const { generateMetadata } = await import("./page");
    expect((await generateMetadata()).robots).toBeUndefined();
    expect((await generateMetadata()).alternates?.canonical).toBe(
      "/elections/presidentielle-2027/montants-annonces"
    );

    getDeclaredAmounts.mockResolvedValue({
      candidates: [bruno],
      citingMeasureCount: 0,
      lastReviewedAt: null,
    });
    expect((await generateMetadata()).robots).toEqual({ index: false, follow: true });
    const { default: Page } = await import("./page");
    render(await Page());
    expect(
      screen.getByRole("heading", { name: "Aucune mesure publiée ne cite de montant" })
    ).toBeInTheDocument();
  });
});
