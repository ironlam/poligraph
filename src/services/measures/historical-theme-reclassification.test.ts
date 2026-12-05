import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  count: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: { measure: { count: mocks.count, findMany: mocks.findMany } },
}));
vi.mock("@/lib/measures/theme-reclassification", () => ({
  MAX_THEME_RECLASSIFICATION_BATCH_SIZE: 100,
  reclassifyMeasureThemeBatch: vi.fn(),
}));
vi.mock("@/services/promises/theme-classifier", () => ({
  PRESIDENTIAL_THEME_CLASSIFIER_VERSION: "test-classifier",
  classifyPresidentialTheme: vi.fn(),
}));

import {
  applyHistoricalThemeReport,
  decideHistoricalTheme,
  generateHistoricalThemeDryRun,
  hashHistoricalThemeReport,
} from "./historical-theme-reclassification";

function row(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    slug: `mesure-${id}`,
    updatedAt: new Date("2026-12-05T10:00:00.000Z"),
    publicationStatus: "PUBLISHED",
    publishedRevision: { text: `Texte publié ${id}` },
    latestRevision: { text: `Brouillon ${id}` },
    ...overrides,
  };
}

describe("reclassement d'un ancien thème présidentiel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.count.mockResolvedValue(3);
  });

  it("n'accepte que les thèmes issus du découpage, au-dessus du seuil de confiance", () => {
    expect(
      decideHistoricalTheme(
        "EDUCATION_CULTURE",
        { theme: "CULTURE", confidence: 0.9, method: "haiku" },
        0.8
      ).outcome
    ).toBe("MOVE");
    expect(
      decideHistoricalTheme(
        "EDUCATION_CULTURE",
        { theme: "CULTURE", confidence: 0.6, method: "haiku" },
        0.8
      ).outcome
    ).toBe("REVIEW");
    expect(
      decideHistoricalTheme(
        "EDUCATION_CULTURE",
        { theme: "SANTE", confidence: 0.99, method: "haiku" },
        0.8
      ).outcome
    ).toBe("REVIEW");
    expect(decideHistoricalTheme("EDUCATION_CULTURE", null, 0.8).outcome).toBe("REVIEW");
  });

  it("classe la formulation publique d'une mesure publiée et le brouillon sinon", async () => {
    mocks.findMany.mockResolvedValue([
      row("a"),
      row("b", { publicationStatus: "DRAFT" }),
      row("c", { publishedRevision: null, latestRevision: null }),
    ]);
    const classify = vi
      .fn()
      .mockResolvedValue({ theme: "EDUCATION_RECHERCHE", confidence: 0.95, method: "haiku" });

    const report = await generateHistoricalThemeDryRun(
      { electionSlug: "presidentielle-2027", theme: "EDUCATION_CULTURE", limit: 3 },
      classify
    );

    expect(classify.mock.calls.map(([text]) => text)).toEqual(["Texte publié a", "Brouillon b"]);
    expect(report.decisions.map((decision) => decision.outcome)).toEqual([
      "MOVE",
      "MOVE",
      "REVIEW",
    ]);
    expect(report.remainingBefore).toBe(3);
    expect(report.nextAfter).toBe("c");
    expect(mocks.findMany.mock.calls[0]![0].where).toEqual({
      theme: "EDUCATION_CULTURE",
      election: { slug: "presidentielle-2027" },
    });
  });

  it("n'applique que les décisions MOVE, avec le hash du rapport et le jeton de version", async () => {
    mocks.findMany.mockResolvedValue([row("a"), row("b")]);
    const classify = vi
      .fn()
      .mockResolvedValueOnce({ theme: "CULTURE", confidence: 0.9, method: "haiku" })
      .mockResolvedValueOnce({ theme: "CULTURE", confidence: 0.5, method: "haiku" });
    const report = await generateHistoricalThemeDryRun(
      { electionSlug: "presidentielle-2027", theme: "EDUCATION_CULTURE", limit: 50 },
      classify
    );
    const raw = JSON.stringify(report);
    const batch = vi.fn().mockResolvedValue({ changedCount: 1, unchangedCount: 0, failures: [] });

    const result = await applyHistoricalThemeReport(raw, batch);

    expect(result).toMatchObject({ changedCount: 1, leftForReview: 1 });
    expect(batch).toHaveBeenCalledExactlyOnceWith([
      {
        measureId: "a",
        targetTheme: "CULTURE",
        expectedUpdatedAt: new Date("2026-12-05T10:00:00.000Z"),
        reclassifiedBy: "script:reclassify-historical-theme",
        fromHistoricalThemeOnly: true,
        evidence: {
          classifierVersion: "test-classifier",
          taxonomyVersion: report.taxonomyVersion,
          reportHash: hashHistoricalThemeReport(raw),
          confidence: 0.9,
          rationale: `Classificateur de thème présidentiel, rapport ${report.runId}`,
        },
      },
    ]);
  });

  it("refuse un rapport dont une décision MOVE vise un thème hors découpage", async () => {
    mocks.findMany.mockResolvedValue([row("a")]);
    const report = await generateHistoricalThemeDryRun(
      { electionSlug: "presidentielle-2027", theme: "EDUCATION_CULTURE", limit: 50 },
      vi.fn().mockResolvedValue({ theme: "CULTURE", confidence: 0.9, method: "haiku" })
    );
    report.decisions[0]!.targetTheme = "SANTE";
    const batch = vi.fn();

    await expect(applyHistoricalThemeReport(JSON.stringify(report), batch)).rejects.toThrow(
      /Décision invalide/
    );
    expect(batch).not.toHaveBeenCalled();
  });
});
