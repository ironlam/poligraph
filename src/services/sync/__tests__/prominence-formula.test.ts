import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  politicians: vi.fn(),
  press: vi.fn(),
  affairs: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    politician: { findMany: h.politicians },
    candidacy: { findMany: vi.fn(async () => []) },
    pressArticleMention: { groupBy: h.press },
    affair: { groupBy: h.affairs },
    $executeRaw: vi.fn(async () => 0),
  },
}));
vi.mock("@/lib/elections/election-id", () => ({ getElectionIdBySlug: async () => "e-2027" }));

import { recalculateProminence } from "../prominence";
import { ACTIVITY_CONFIG, MEDIA_CONFIG, SCORE_CAPS, pressPoints } from "@/config/prominence";

const person = (id: string) => ({
  id,
  mandates: [],
  partyHistory: [],
  _count: { votes: 0, factCheckMentions: 0 },
});

/** Answers the 3-month and 12-month press counts with the given mention numbers. */
function pressCounts(recent: number, year: number) {
  h.press.mockImplementation(async ({ where }) => {
    const since: Date = where.article.publishedAt.gte;
    const monthsBack = Math.round((Date.now() - since.getTime()) / (1000 * 60 * 60 * 24 * 30.4));
    const count = monthsBack <= MEDIA_CONFIG.recentMonths ? recent : year;
    return count > 0 ? [{ politicianId: "p", _count: { politicianId: count } }] : [];
  });
}

describe("pressPoints", () => {
  it("donne plus de poids aux premiers articles puis plafonne à la saturation", () => {
    expect(pressPoints(0, 150, 500)).toBe(0);
    const thirty = pressPoints(30, 150, 500);
    const thousand = pressPoints(1300, 150, 500);
    expect(thirty).toBeGreaterThan(pressPoints(5, 150, 500));
    expect(thirty).toBeLessThan(thousand);
    expect(pressPoints(500, 150, 500)).toBe(150);
    expect(thousand).toBe(150);
  });
});

describe("score de notoriété", () => {
  it("ne lit jamais les affaires judiciaires", async () => {
    h.politicians.mockResolvedValueOnce([person("p")]);
    pressCounts(0, 0);

    const stats = await recalculateProminence({ dryRun: true });

    expect(h.affairs).not.toHaveBeenCalled();
    expect(stats.maxScore).toBe(0);
  });

  it("additionne la presse des 3 derniers mois et celle des 12 derniers mois", async () => {
    h.politicians.mockResolvedValueOnce([person("p")]);
    pressCounts(30, 52);

    const stats = await recalculateProminence({ dryRun: true });

    const expected =
      pressPoints(30, SCORE_CAPS.media, MEDIA_CONFIG.saturation) +
      pressPoints(52, ACTIVITY_CONFIG.maxPressPoints, ACTIVITY_CONFIG.pressSaturation);
    expect(stats.maxScore).toBe(expected);
  });
});
