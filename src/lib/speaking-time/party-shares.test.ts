import { describe, expect, it } from "vitest";
import {
  buildPartySpeakingTime,
  formatLongDuration,
  formatMonthRange,
  formatShare,
  resolvePartySlug,
} from "./party-shares";

const PARTIES = [
  { slug: "rassemblement-national", name: "Rassemblement National" },
  { slug: "renaissance", name: "Renaissance" },
  { slug: "les-ecologistes-europe-ecologie-les-verts", name: "Les Écologistes – EELV" },
];

const SOURCES = [
  { title: "Arcom", url: "https://www.data.gouv.fr/datasets/x/", publishedAt: "2026-02-25" },
];

function build(totals: Array<{ affiliation: string | null; seconds: number }>, minShare = 0.1) {
  return buildPartySpeakingTime({
    totals,
    parties: PARTIES,
    months: ["2025-03", "2025-01", "2025-02"],
    sources: SOURCES,
    minShare,
  });
}

describe("buildPartySpeakingTime", () => {
  it("met l'exécutif à part et exclut les propos du président hors débat politique", () => {
    const view = build([
      { affiliation: "Ministre", seconds: 200 },
      { affiliation: "Premier Ministre", seconds: 50 },
      { affiliation: "Président de la République en débat politique", seconds: 50 },
      { affiliation: "Président de la République hors débat politique", seconds: 999 },
      { affiliation: "Rassemblement national", seconds: 400 },
      { affiliation: "Renaissance", seconds: 300 },
    ])!;
    expect(view.countedSeconds).toBe(1000);
    expect(view.executive).toEqual({ seconds: 300, share: 0.3 });
    expect(view.presidentOutsideDebateSeconds).toBe(999);
    expect(view.listed.map((share) => [share.label, share.share])).toEqual([
      ["Rassemblement national", 0.4],
      ["Renaissance", 0.3],
    ]);
    expect(view.firstMonth).toBe("2025-01");
    expect(view.lastMonth).toBe("2025-03");
    expect(view.monthCount).toBe(3);
  });

  it("replie sous « Autres » les étiquettes sous le seuil, seuil inclus dans la liste", () => {
    const view = build([
      { affiliation: "Renaissance", seconds: 80 },
      { affiliation: "Divers", seconds: 10 },
      { affiliation: "Autre", seconds: 9 },
      { affiliation: null, seconds: 1 },
    ])!;
    expect(view.listed.map((share) => share.label)).toEqual(["Renaissance", "Divers"]);
    expect(view.others.map((share) => share.label)).toEqual(["Autre", null]);
  });

  it("additionne les lignes d'une même étiquette et ignore les durées nulles", () => {
    const view = build([
      { affiliation: "Renaissance", seconds: 30 },
      { affiliation: "Renaissance", seconds: 70 },
      { affiliation: "Divers", seconds: 0 },
    ])!;
    expect(view.listed).toHaveLength(1);
    expect(view.listed[0]!.seconds).toBe(100);
    expect(view.others).toHaveLength(0);
  });

  it("ne rend rien sans mois ni durée comptée", () => {
    expect(
      buildPartySpeakingTime({ totals: [], parties: [], months: [], sources: [], minShare: 0.01 })
    ).toBeNull();
    expect(
      build([{ affiliation: "Président de la République hors débat politique", seconds: 5 }])
    ).toBeNull();
  });
});

describe("resolvePartySlug", () => {
  it("relie une étiquette au parti de même nom, casse et accents mis à part", () => {
    expect(resolvePartySlug("Rassemblement national", PARTIES)).toBe("rassemblement-national");
  });

  it("applique la correspondance relue quand le nom diffère", () => {
    expect(resolvePartySlug("Les Ecologistes", PARTIES)).toBe(
      "les-ecologistes-europe-ecologie-les-verts"
    );
    expect(resolvePartySlug("Les Ecologistes", [])).toBeNull();
  });

  it("laisse sans lien une étiquette sans parti, absente ou homonyme", () => {
    expect(resolvePartySlug("Divers Droite", PARTIES)).toBeNull();
    expect(resolvePartySlug(null, PARTIES)).toBeNull();
    const twins = [
      { slug: "a", name: "Renaissance" },
      { slug: "b", name: "renaissance" },
    ];
    expect(resolvePartySlug("Renaissance", twins)).toBeNull();
  });
});

describe("formats", () => {
  it("écrit une part avec une décimale", () => {
    expect(formatShare(0.1316)).toBe("13,2\u00a0%");
    expect(formatShare(0.01)).toBe("1,0\u00a0%");
  });

  it("écrit les longues durées en heures entières", () => {
    expect(formatLongDuration(645 * 3600 + 700)).toBe("645\u00a0h");
    expect(formatLongDuration(3 * 3600)).toBe("3 h 00");
  });
});

describe("formatMonthRange", () => {
  it("écrit la période sur une année, sur deux années et pour un seul mois", () => {
    expect(formatMonthRange("2025-01", "2025-12")).toBe("de janvier à décembre 2025");
    expect(formatMonthRange("2025-04", "2026-03")).toBe("d'avril 2025 à mars 2026");
    expect(formatMonthRange("2025-08", "2025-10")).toBe("d'août à octobre 2025");
    expect(formatMonthRange("2025-12", "2025-12")).toBe("en décembre 2025");
  });
});
