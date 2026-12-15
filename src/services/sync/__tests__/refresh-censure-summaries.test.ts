import { beforeEach, describe, expect, it, vi } from "vitest";

const scrutinFindMany = vi.fn();
const scrutinUpdate = vi.fn();
const governmentFindMany = vi.fn();
const callMistral = vi.fn();
vi.mock("@/lib/db", () => ({
  db: {
    scrutin: {
      findMany: (...a: unknown[]) => scrutinFindMany(...a),
      update: (...a: unknown[]) => scrutinUpdate(...a),
    },
    government: { findMany: (...a: unknown[]) => governmentFindMany(...a) },
  },
}));
vi.mock("@/lib/api/mistral", () => ({
  callMistral: (...a: unknown[]) => callMistral(...a),
  extractMistralText: () => "",
}));

import {
  generateScrutinSummaries,
  refreshCensureSummaries,
} from "@/services/sync/generate-scrutin-summaries";
import { buildCensureSummary } from "@/lib/votes/censure-summary";

const MOTION = {
  id: "s1",
  title:
    "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par M. Boris Vallaud et 60 députés.",
  votingDate: new Date("2026-12-14T00:00:00Z"),
  result: "REJECTED" as const,
  votesFor: 166,
  officialGroupCounts: [{ memberCount: 300 }, { memberCount: 274 }],
};
const GOVERNMENTS = [
  {
    slug: "lecornu-2",
    name: "Gouvernement Sébastien Lecornu II",
    primeMinisterAppointedAt: new Date("2025-10-10T00:00:00Z"),
  },
];
const TEMPLATE = buildCensureSummary({
  title: MOTION.title,
  votingDate: MOTION.votingDate,
  result: MOTION.result,
  votesFor: MOTION.votesFor,
  memberCounts: [300, 274],
  governmentName: "Gouvernement Sébastien Lecornu II",
});

beforeEach(() => {
  scrutinFindMany.mockReset();
  scrutinUpdate.mockReset();
  governmentFindMany.mockReset();
  callMistral.mockReset();
  governmentFindMany.mockResolvedValue(GOVERNMENTS);
});

describe("refreshCensureSummaries", () => {
  it("remplace un résumé écrit par le modèle par le gabarit", async () => {
    scrutinFindMany.mockResolvedValue([
      { ...MOTION, summary: "La motion a été rejetée, aucun député n'ayant voté en sa faveur." },
    ]);

    expect(await refreshCensureSummaries()).toBe(1);
    expect(scrutinUpdate).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { summary: TEMPLATE },
    });
    expect(TEMPLATE).toContain("166 voix pour, 288 requises (majorité absolue des 574 députés)");
    expect(TEMPLATE).toContain("Le gouvernement Sébastien Lecornu II reste en fonction.");
  });

  it("n'écrit rien quand le résumé stocké est déjà celui du gabarit", async () => {
    scrutinFindMany.mockResolvedValue([{ ...MOTION, summary: TEMPLATE }]);

    expect(await refreshCensureSummaries()).toBe(0);
    expect(scrutinUpdate).not.toHaveBeenCalled();
  });

  it("ne lit que les motions de censure de l'Assemblée", async () => {
    scrutinFindMany.mockResolvedValue([]);

    await refreshCensureSummaries(["s1"]);
    expect(scrutinFindMany.mock.calls[0]![0].where).toEqual({
      id: { in: ["s1"] },
      chamber: "AN",
      codeTypeVote: "MOC",
    });
  });
});

describe("generateScrutinSummaries", () => {
  it("écarte les motions de censure des candidats envoyés au modèle", async () => {
    // First call: the motions for the template. Second: the model candidates, none here.
    scrutinFindMany.mockResolvedValueOnce([{ ...MOTION, summary: null }]).mockResolvedValueOnce([]);

    const stats = await generateScrutinSummaries({ limit: 5 });

    expect(stats.censureTemplated).toBe(1);
    expect(callMistral).not.toHaveBeenCalled();
    expect(scrutinFindMany.mock.calls[1]![0].where.AND).toEqual([
      { OR: [{ codeTypeVote: null }, { codeTypeVote: { not: "MOC" } }] },
    ]);
  });
});
