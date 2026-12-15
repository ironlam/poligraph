import { describe, it, expect, vi, beforeEach } from "vitest";

// The lookup tries findUnique (slug, id, externalId) then findFirst.
const findUnique = vi.fn();
const findFirst = vi.fn();
vi.mock("@/lib/db", () => ({
  db: { scrutin: { findUnique: () => findUnique(), findFirst: () => findFirst() } },
}));

import { generateMetadata } from "@/app/parlement/votes/[slug]/page";

const metadataFor = (slug: string) => generateMetadata({ params: Promise.resolve({ slug }) });

beforeEach(() => {
  findUnique.mockReset();
  findFirst.mockReset();
  findFirst.mockResolvedValue(null);
});

describe("/parlement/votes/[slug] metadata", () => {
  it("noindex un scrutin inexistant au lieu de l'offrir à l'indexation", async () => {
    findUnique.mockResolvedValue(null);

    const m = await metadataFor("x-bidon");

    expect(m.title).toBe("Scrutin non trouvé");
    expect(m.robots).toEqual({ index: false, follow: true });
  });

  it("laisse intacte la metadata d'un scrutin existant", async () => {
    findUnique.mockResolvedValue({
      slug: "scrutin-reel",
      externalId: "VTANR5L17V5283",
      title: "Titre officiel du scrutin",
      chamber: "AN",
      type: "ORDINAIRE",
      result: "ADOPTED",
      votingDate: new Date("2026-03-04T00:00:00Z"),
      votesFor: 300,
      votesAgainst: 100,
      votesAbstain: 10,
      summary: "Un résumé du scrutin.",
      citizenImpact: null,
      policyTitle: null,
      importance: { isKeyVote: true },
      votes: [],
      dossierLegislatif: null,
    });

    const m = await metadataFor("scrutin-reel");

    expect(m.title).toBe("Scrutin n° 5283 Assemblée nationale - Titre officiel du scrutin");
    expect(m.description).toBe("Un résumé du scrutin.");
    expect(m.alternates?.canonical).toBe("/parlement/votes/scrutin-reel");
    expect(m.robots).not.toEqual({ index: false, follow: true });
  });

  it("décrit une motion de censure par son résumé au gabarit, avant l'explication du modèle", async () => {
    const headline =
      "Motion de censure rejetée à l'Assemblée nationale le 14 décembre 2026 : 125 voix pour, 288 requises (majorité absolue des 574 députés).";
    findUnique.mockResolvedValue({
      slug: "motion",
      externalId: "VTANR5L17V10423",
      title:
        "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par Mme Mathilde Panot et 113 députés.",
      chamber: "AN",
      type: "MOTION",
      result: "REJECTED",
      votingDate: new Date("2026-12-14T00:00:00Z"),
      votesFor: 125,
      votesAgainst: 0,
      votesAbstain: 0,
      summary: `${headline}\n\nElle a été déposée par Mme Mathilde Panot et 113 députés.`,
      citizenImpact:
        "**De quoi s'agit-il ?**\n\nUne motion doit obtenir au moins 289 voix sur 577 députés.",
      policyTitle: null,
      importance: null,
      votes: [],
      dossierLegislatif: null,
    });

    expect((await metadataFor("motion")).description).toBe(headline);
  });

  it("ne promeut pas un ancien résumé de motion écrit par le modèle", async () => {
    findUnique.mockResolvedValue({
      slug: "motion",
      externalId: "VTANR5L17V10423",
      title: "la motion de censure déposée par Mme Mathilde Panot et 113 députés.",
      chamber: "AN",
      type: "MOTION",
      result: "REJECTED",
      votingDate: new Date("2026-12-14T00:00:00Z"),
      votesFor: 125,
      votesAgainst: 0,
      votesAbstain: 0,
      summary: "La motion a été rejetée, aucun député n'ayant voté en sa faveur.",
      citizenImpact: "**De quoi s'agit-il ?**\n\nLes députés ont examiné une motion de censure.",
      policyTitle: null,
      importance: null,
      votes: [],
      dossierLegislatif: null,
    });

    expect((await metadataFor("motion")).description).toBe(
      "Les députés ont examiné une motion de censure."
    );
  });

  it("laisse intacte la metadata d'une archive par date, sans requête", async () => {
    const m = await metadataFor("2026-03-04");

    expect(m.title).toBe("Votes du 4 mars 2026");
    expect(m.alternates?.canonical).toBe("/parlement/votes/2026-03-04");
    expect(findUnique).not.toHaveBeenCalled();
  });
});
