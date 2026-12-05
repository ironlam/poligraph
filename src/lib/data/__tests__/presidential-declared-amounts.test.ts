import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCandidates: vi.fn(),
  getCounts: vi.fn(),
  getContaining: vi.fn(),
  getReviewDate: vi.fn(),
  findElection: vi.fn(),
  cacheTag: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: { election: { findUnique: mocks.findElection } } }));
vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: mocks.cacheTag }));
vi.mock("../presidential-candidates-public", () => ({
  getPublicPresidentialCandidates: mocks.getCandidates,
}));
vi.mock("../measures", () => ({
  getPublicCurrentMeasureCountsByCandidacy: mocks.getCounts,
  getPublicMeasuresContainingTerms: mocks.getContaining,
  getLatestPresidentialReviewDate: mocks.getReviewDate,
}));

function candidate(id: string, name: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    candidateName: name,
    politicianSlug: name.toLowerCase().replace(" ", "-"),
    status: "DECLARE",
    partyLabel: null,
    accentColor: null,
    ...overrides,
  };
}

function measure(
  id: string,
  candidacyId: string,
  text: string,
  theme = "ECONOMIE_BUDGET",
  budgetEffect: { nature: string; amountEuros: number | null; period: string } | null = null
) {
  return {
    id,
    slug: id,
    theme,
    candidacyId,
    text,
    budgetEffect,
    sources: [
      {
        url: `https://example.org/${id}/presse`,
        tier: "SECONDARY",
        sourceKind: "ARTICLE_PRESSE",
        publishedAt: new Date("2026-01-01T00:00:00Z"),
      },
      {
        url: `https://example.org/${id}/programme`,
        tier: "PRIMARY",
        sourceKind: "PROGRAMME_CANDIDAT",
        publishedAt: new Date("2026-03-12T00:00:00Z"),
      },
    ],
  };
}

describe("montants annoncés, présidentielle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findElection.mockResolvedValue({ id: "election" });
    mocks.getReviewDate.mockResolvedValue(new Date("2026-11-30T00:00:00Z"));
    mocks.getCandidates.mockResolvedValue([
      candidate("c1", "Alice Martin"),
      candidate("c2", "Bruno Zola"),
      candidate("c3", "Chloé Retirée", { status: "RETIRE" }),
      candidate("c4", "Denis Sansprogramme"),
      candidate("c5", "Emma Sansfiche", { politicianSlug: null }),
    ]);
    mocks.getCounts.mockResolvedValue(
      new Map([
        ["c1", 40],
        ["c2", 12],
        ["c3", 9],
        ["c5", 3],
      ])
    );
    mocks.getContaining.mockResolvedValue([
      measure("m1", "c1", "Porter le SMIC à 1 700 euros net.", "EMPLOI_TRAVAIL"),
      measure("m2", "c1", "Sortir la France de l'euro."),
      measure("m3", "c1", "Investir 12 milliards d'euros par an."),
      measure("m4", "c3", "Verser 500 euros à chaque foyer."),
      measure("m5", "c5", "Verser 200 euros à chaque foyer."),
    ]);
  });

  it("applique la règle en code et non le préfiltre de la base", async () => {
    const { loadPresidentialDeclaredAmounts } = await import("../presidential-declared-amounts");
    const data = await loadPresidentialDeclaredAmounts("election", "presidentielle-2027");

    const alice = data.candidates.find((row) => row.candidacyId === "c1");
    expect(alice?.measures.map((row) => row.id)).not.toContain("m2");
    expect(alice?.measures).toHaveLength(2);
    expect(data.citingMeasureCount).toBe(2);
  });

  it("garde une candidature sans montant, avec son nombre de mesures publiées", async () => {
    const { loadPresidentialDeclaredAmounts } = await import("../presidential-declared-amounts");
    const data = await loadPresidentialDeclaredAmounts("election", "presidentielle-2027");

    expect(data.candidates.map((row) => [row.name, row.publishedMeasureCount])).toEqual([
      ["Alice Martin", 40],
      ["Bruno Zola", 12],
    ]);
    expect(data.candidates[1]?.measures).toEqual([]);
  });

  it("écarte les candidatures retirées, sans programme publié ou sans fiche", async () => {
    const { loadPresidentialDeclaredAmounts } = await import("../presidential-declared-amounts");
    const data = await loadPresidentialDeclaredAmounts("election", "presidentielle-2027");

    expect(data.candidates.map((row) => row.candidacyId)).toEqual(["c1", "c2"]);
  });

  it("range les mesures dans l'ordre des thèmes et cite la source primaire", async () => {
    const { loadPresidentialDeclaredAmounts } = await import("../presidential-declared-amounts");
    const { THEMES_IN_ORDER } = await import("@/lib/presidentielle/themes");
    const data = await loadPresidentialDeclaredAmounts("election", "presidentielle-2027");

    const measures = data.candidates[0]!.measures;
    const order: readonly string[] = THEMES_IN_ORDER;
    const ranks = measures.map((row) => order.indexOf(row.theme));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(measures.every((row) => row.sourceUrl?.endsWith("/programme"))).toBe(true);
    expect(measures[0]?.sourceKind).toBe("PROGRAMME_CANDIDAT");
  });

  it("ne compte les étiquettes que lorsque toutes les mesures citées sont validées", async () => {
    const { loadPresidentialDeclaredAmounts } = await import("../presidential-declared-amounts");
    const spending = { nature: "DEPENSE_NOUVELLE", amountEuros: 12_000_000_000, period: "PAR_AN" };
    const reference = { nature: "MONTANT_DE_REFERENCE", amountEuros: null, period: "NON_PRECISEE" };

    mocks.getContaining.mockResolvedValue([
      measure("m1", "c1", "Porter le SMIC à 1 700 euros net.", "EMPLOI_TRAVAIL", reference),
      measure("m3", "c1", "Investir 12 milliards d'euros par an."),
    ]);
    const partial = await loadPresidentialDeclaredAmounts("election", "presidentielle-2027");
    expect(partial.candidates[0]?.labelCounts).toBeNull();
    // The validated label still shows on its own measure.
    expect(partial.candidates[0]?.measures.find((row) => row.id === "m1")?.budgetEffect).toEqual(
      reference
    );

    mocks.getContaining.mockResolvedValue([
      measure("m1", "c1", "Porter le SMIC à 1 700 euros net.", "EMPLOI_TRAVAIL", reference),
      measure("m3", "c1", "Investir 12 milliards d'euros par an.", "ECONOMIE_BUDGET", spending),
      measure("m6", "c1", "Investir 3 milliards d'euros.", "ECONOMIE_BUDGET", spending),
    ]);
    const complete = await loadPresidentialDeclaredAmounts("election", "presidentielle-2027");
    expect(complete.candidates[0]?.labelCounts).toEqual([
      { nature: "DEPENSE_NOUVELLE", count: 2 },
      { nature: "MONTANT_DE_REFERENCE", count: 1 },
    ]);
    // A candidacy with no citing measure has nothing to count.
    expect(complete.candidates[1]?.labelCounts).toBeNull();
  });

  it("lit la base avec les termes du préfiltre de la règle", async () => {
    const { loadPresidentialDeclaredAmounts } = await import("../presidential-declared-amounts");
    const { EURO_AMOUNT_PREFILTER_TERMS } = await import("@/lib/presidentielle/declared-amounts");
    await loadPresidentialDeclaredAmounts("election", "presidentielle-2027");

    expect(mocks.getContaining).toHaveBeenCalledWith("election", EURO_AMOUNT_PREFILTER_TERMS);
  });

  it("se périme avec les mesures et avec les candidatures de l'élection", async () => {
    const { getPresidentialDeclaredAmounts } = await import("../presidential-declared-amounts");
    await getPresidentialDeclaredAmounts("presidentielle-2027");

    expect(mocks.cacheTag).toHaveBeenCalledWith(
      "election-measures:election",
      "election-candidacies:election"
    );
  });

  it("répond null pour une élection inconnue", async () => {
    mocks.findElection.mockResolvedValue(null);
    const { getPresidentialDeclaredAmounts } = await import("../presidential-declared-amounts");

    expect(await getPresidentialDeclaredAmounts("inconnue")).toBeNull();
  });
});
