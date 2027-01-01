import { describe, expect, it } from "vitest";
import {
  compareBySurname,
  hasPresidentialSpeakingTime,
  surnameSortKey,
  buildCampaignPhases,
  buildProfileSpeakingTime,
  formatIsoDay,
  formatMonth,
  formatShortMonth,
  formatSpeakingDuration,
  pickCampaignReleases,
  type CampaignRelease,
} from "./aggregate";

const source = (month: string) => ({
  title: `TP ${month}`,
  url: `https://static.data.gouv.fr/${month}.csv`,
  publishedAt: `${month}-28`,
});

const releases = ["2025-10", "2025-11", "2025-12"].map((month) => ({
  month,
  source: source(month),
}));

describe("buildProfileSpeakingTime", () => {
  it("résume le dernier mois, complète les mois sans chiffre et garde le reste des antennes", () => {
    const result = buildProfileSpeakingTime({
      label: "ATTAL Gabriel",
      releases,
      figures: [
        { month: "2025-10", service: "TF1", programType: "JTF", seconds: 100 },
        { month: "2025-12", service: "TF1", programType: "JTF", seconds: 300 },
        { month: "2025-12", service: "RTL", programType: "PROG", seconds: 200 },
        { month: "2025-12", service: "BFMTV", programType: "MAG", seconds: 50 },
      ],
      monthsShown: 12,
      topServices: 2,
    });
    expect(result).not.toBeNull();
    expect(result!.months).toEqual([
      { month: "2025-10", seconds: 100 },
      { month: "2025-11", seconds: 0 },
      { month: "2025-12", seconds: 550 },
    ]);
    expect(result!.latest.seconds).toBe(550);
    expect(result!.latest.services).toEqual([
      { key: "TF1", seconds: 300 },
      { key: "RTL", seconds: 200 },
    ]);
    expect(result!.latest.otherServices).toEqual({ count: 1, seconds: 50 });
    expect(result!.latest.programTypes.map((share) => share.key)).toEqual(["JTF", "MAG", "PROG"]);
    expect(result!.source).toEqual(source("2025-12"));
  });

  it("ne montre rien sans chiffre dans la fenêtre", () => {
    const result = buildProfileSpeakingTime({
      label: "x",
      releases,
      figures: [{ month: "2025-10", service: "TF1", programType: "JTF", seconds: 100 }],
      monthsShown: 2,
      topServices: 5,
    });
    expect(result).toBeNull();
  });
});

describe("campagne", () => {
  const files: CampaignRelease[] = [
    { id: "a", periodStart: "2027-01-04", periodEnd: "2027-01-17", source: source("2027-01") },
    { id: "b", periodStart: "2027-01-04", periodEnd: "2027-01-31", source: source("2027-02") },
    { id: "c", periodStart: "2027-03-16", periodEnd: "2027-03-29", source: source("2027-03") },
  ];

  it("garde le dernier fichier cumulé de chaque période, la plus récente d'abord", () => {
    expect(pickCampaignReleases(files).map((file) => file.id)).toEqual(["c", "b"]);
  });

  it("sépare candidat, soutiens et antenne, par ordre alphabétique", () => {
    const phases = buildCampaignPhases(files, [
      {
        releaseId: "b",
        label: "Zoé MARTIN",
        politicianSlug: null,
        category: "CANDIDAT",
        seconds: 10,
      },
      {
        releaseId: "b",
        label: "Alain DURAND",
        politicianSlug: "alain-durand",
        category: "CANDIDAT",
        seconds: 60,
      },
      {
        releaseId: "b",
        label: "Alain DURAND",
        politicianSlug: "alain-durand",
        category: "SOUTIENS",
        seconds: 30,
      },
      {
        releaseId: "a",
        label: "Alain DURAND",
        politicianSlug: "alain-durand",
        category: "CANDIDAT",
        seconds: 999,
      },
      {
        releaseId: "c",
        label: "Alain DURAND",
        politicianSlug: "alain-durand",
        category: "ANTENNE",
        seconds: 90,
      },
    ]);
    expect(phases).toHaveLength(2);
    expect(phases[0]!.hasAntenna).toBe(true);
    expect(phases[1]!.hasAntenna).toBe(false);
    expect(phases[1]!.candidates).toEqual([
      {
        label: "Alain DURAND",
        politicianSlug: "alain-durand",
        candidateSeconds: 60,
        supportSeconds: 30,
        antennaSeconds: 0,
      },
      {
        label: "Zoé MARTIN",
        politicianSlug: null,
        candidateSeconds: 10,
        supportSeconds: 0,
        antennaSeconds: 0,
      },
    ]);
  });
});

describe("formats", () => {
  it("écrit les durées, les mois et les jours en français", () => {
    expect(formatSpeakingDuration(45)).toBe("45 s");
    expect(formatSpeakingDuration(600)).toBe("10 min");
    expect(formatSpeakingDuration(8040)).toBe("2 h 14");
    expect(formatMonth("2025-12")).toBe("décembre 2025");
    expect(formatShortMonth("2025-12")).toBe("déc. 2025");
    expect(formatIsoDay("2027-01-01")).toBe("1er janvier 2027");
    expect(formatIsoDay("2027-01-04")).toBe("4 janvier 2027");
  });
});

describe("ordre alphabétique", () => {
  it("range par nom de famille, que l'Arcom l'écrive avant ou après le prénom", () => {
    expect(surnameSortKey("Bruno RETAILLEAU")).toBe("RETAILLEAU Bruno");
    expect(surnameSortKey("LE PEN Marine")).toBe("LE PEN Marine");
    const labels = [
      "Bruno RETAILLEAU",
      "Jordan BARDELLA",
      "Édouard PHILIPPE",
      "Jean-Luc MÉLENCHON",
    ];
    expect([...labels].sort(compareBySurname)).toEqual([
      "Jordan BARDELLA",
      "Jean-Luc MÉLENCHON",
      "Édouard PHILIPPE",
      "Bruno RETAILLEAU",
    ]);
  });
});

describe("hasPresidentialSpeakingTime", () => {
  it("ne compte pas un mois sans candidat affiché", () => {
    expect(hasPresidentialSpeakingTime(null)).toBe(false);
    const monthly = { month: "2025-12", source: source("2025-12"), candidates: [] };
    expect(hasPresidentialSpeakingTime({ phases: [], monthly })).toBe(false);
    expect(
      hasPresidentialSpeakingTime({
        phases: [],
        monthly: { ...monthly, candidates: [{ label: "x", politicianSlug: "x", seconds: 0 }] },
      })
    ).toBe(true);
  });
});
