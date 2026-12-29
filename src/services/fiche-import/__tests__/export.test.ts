import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  findPolitician: vi.fn(),
  findMandates: vi.fn(),
  findAffairs: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    politician: { findUnique: h.findPolitician },
    mandate: { findMany: h.findMandates },
    affair: { findMany: h.findAffairs },
  },
}));

import { exportFiche } from "../export";
import { ficheImportSchema } from "@/lib/fiche-import/schema";
import { safeJsonParseOrThrow } from "@/lib/api/safe-json";

const mandate = {
  type: "MAIRE_ARRONDISSEMENT",
  title: "Maire du 3e arrondissement de Paris",
  institution: "Mairie du 3e arrondissement",
  departmentCode: null,
  startDate: new Date("1995-01-01T00:00:00Z"),
  startDatePrecision: "YEAR",
  endDate: new Date("2020-07-11T00:00:00Z"),
  endDatePrecision: "DAY",
  isCurrent: false,
  sourceUrl: "https://www.lemonde.fr/a",
  officialUrl: null,
  localData: { communeId: "75056", regionCode: null, epciSiren: null },
};

const affair = {
  publicId: "AF-000010",
  slug: "nom-proces",
  title: "Procès",
  description: "Faits sourcés",
  status: "RENVOI_TRIBUNAL",
  category: "AUTRE",
  jurisdictionOrder: "PENAL",
  involvement: "DIRECT",
  involvementNote: null,
  subjectLabel: null,
  subjectKind: null,
  subjectNote: null,
  isRelatedToMandate: true,
  factsDate: new Date("2019-01-01T00:00:00Z"),
  startDate: null,
  verdictDate: null,
  court: null,
  caseNumber: null,
  sentence: null,
  appeal: false,
  prisonMonths: null,
  prisonFirmMonths: null,
  fineAmount: null,
  ineligibilityMonths: null,
  ineligibilityFirmMonths: null,
  communityService: null,
  otherSentence: null,
  sources: [
    {
      url: "https://www.lemonde.fr/b",
      title: "Article",
      publisher: "Le Monde",
      publishedAt: new Date("2025-02-18T00:00:00Z"),
      excerpt: null,
      sourceType: "PRESSE",
    },
  ],
  events: [
    {
      type: "MISE_EN_EXAMEN",
      date: new Date("2020-10-01T00:00:00Z"),
      datePrecision: "MONTH",
      dateEnd: null,
      occurrence: "HELD",
      outcome: null,
      title: "Mise en examen",
      court: null,
      description: null,
      sourceUrl: "https://www.lemonde.fr/c",
      sourceTitle: null,
      sourceKind: "PRESS",
      incidental: false,
      corroborationUrl: null,
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  h.findPolitician.mockResolvedValue({
    publicId: "PG-000042",
    slug: "pierre-exemple",
    fullName: "Pierre Exemple",
  });
  h.findMandates.mockResolvedValue([mandate]);
  h.findAffairs.mockResolvedValue([affair]);
});

describe("exportFiche", () => {
  it("produit un fichier que l'import relit tel quel, affaires nommées par leur poligraphId", async () => {
    const result = await exportFiche("pol_1");
    expect(result!.notes).toEqual([]);
    const parsed = ficheImportSchema.parse(safeJsonParseOrThrow(result!.text));
    expect(parsed.politician).toEqual({ existing: "PG-000042" });
    expect(parsed.mandates[0]).toMatchObject({ startDate: "1995", endDate: "2020-07-11" });
    expect(parsed.affairs[0]).toMatchObject({ existing: "AF-000010", title: "Procès" });
    expect(parsed.affairs[0]!.events[0]!.datePrecision).toBe("MONTH");
  });

  it("laisse de côté un mandat sans source https et le dit", async () => {
    h.findMandates.mockResolvedValue([{ ...mandate, sourceUrl: null }]);
    const result = await exportFiche("pol_1");
    expect(result!.notes[0]).toContain("Maire du 3e arrondissement de Paris");
    expect(safeJsonParseOrThrow(result!.text)).toMatchObject({ mandates: [] });
  });

  it("répond null pour une fiche inconnue", async () => {
    h.findPolitician.mockResolvedValue(null);
    expect(await exportFiche("nope")).toBeNull();
  });
});
