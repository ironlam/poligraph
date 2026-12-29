import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  findPolitician: vi.fn(),
  findParties: vi.fn(),
  findCommunes: vi.fn(),
  findMandates: vi.fn(),
  findAffairs: vi.fn(),
  homonyms: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    politician: { findUnique: h.findPolitician },
    party: { findMany: h.findParties },
    commune: { findMany: h.findCommunes },
    mandate: { findMany: h.findMandates },
    affair: { findMany: h.findAffairs },
  },
}));
vi.mock("@/lib/politicians/homonyms", () => ({ findHomonyms: h.homonyms }));

import { analyzeFicheImport } from "../analyze";
import { ficheImportSchema, type FicheImport } from "@/lib/fiche-import/schema";
import { FICHE_IMPORT_TEMPLATE } from "@/lib/fiche-import/template";

function parse(overrides: Record<string, unknown> = {}): FicheImport {
  return ficheImportSchema.parse({ ...structuredClone(FICHE_IMPORT_TEMPLATE), ...overrides });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.homonyms.mockResolvedValue([]);
  h.findParties.mockResolvedValue([{ id: "party_1", shortName: "SIGLE" }]);
  h.findCommunes.mockResolvedValue([{ id: "75056" }]);
  h.findMandates.mockResolvedValue([]);
  h.findAffairs.mockResolvedValue([]);
});

describe("analyzeFicheImport", () => {
  it("décrit une nouvelle fiche et ce qui sera créé", async () => {
    const { report, resolved } = await analyzeFicheImport(parse());
    expect(report.errors).toEqual([]);
    expect(report.target).toMatchObject({ kind: "new", fullName: "Prénom Nom", homonyms: [] });
    expect(report.counts).toEqual({ mandates: 1, affairs: 1, sources: 1, events: 2 });
    expect(resolved.party).toEqual({ id: "party_1", shortName: "SIGLE" });
  });

  it("signale les sources hors des médias admis sans bloquer", async () => {
    const { report } = await analyzeFicheImport(parse());
    expect(report.errors).toEqual([]);
    expect(report.warnings.some((w) => w.includes("exemple-media.fr"))).toBe(true);
  });

  it("bloque un parti inconnu et une commune inconnue", async () => {
    h.findParties.mockResolvedValue([]);
    h.findCommunes.mockResolvedValue([]);
    const { report } = await analyzeFicheImport(parse());
    expect(report.errors).toHaveLength(2);
    expect(report.errors.join(" ")).toContain("75056");
  });

  it("met en garde contre un MAIRE sur la commune de Paris", async () => {
    const input = parse();
    input.mandates[0]!.type = "MAIRE";
    const { report } = await analyzeFicheImport(input);
    expect(report.warnings.some((w) => w.includes("MAIRE_ARRONDISSEMENT"))).toBe(true);
  });

  it("retrouve une fiche existante par son poligraphId, même écrit sans tiret", async () => {
    h.findPolitician.mockResolvedValue({
      id: "pol_1",
      slug: "prenom-nom",
      publicId: "PG-000123",
      fullName: "Prénom Nom",
      publicationStatus: "PUBLISHED",
    });
    const { report, resolved } = await analyzeFicheImport(
      parse({ politician: { existing: "pg000123" } })
    );
    expect(h.findPolitician).toHaveBeenCalledWith(
      expect.objectContaining({ where: { publicId: "PG-000123" } })
    );
    expect(resolved.existing).toEqual({ id: "pol_1", slug: "prenom-nom" });
    expect(report.errors).toEqual([]);
  });

  describe("fiche existante : différentiel", () => {
    const EXISTING = { politician: { existing: "PG-000123" } };
    const storedMandate = (overrides: Record<string, unknown> = {}) => ({
      id: "m_1",
      type: "MAIRE_ARRONDISSEMENT",
      title: "Maire du 3e arrondissement de Paris",
      institution: "Mairie du 3e arrondissement",
      departmentCode: null,
      startDate: new Date("1995-07-03T00:00:00Z"),
      endDate: new Date("2020-07-11T00:00:00Z"),
      endDatePrecision: "DAY",
      isCurrent: false,
      officialUrl: null,
      updatedAt: new Date("2026-12-01T10:00:00Z"),
      localData: { communeId: "75056", regionCode: null, epciSiren: null },
      ...overrides,
    });
    const template = FICHE_IMPORT_TEMPLATE.affairs[0];
    const storedAffair = (overrides: Record<string, unknown> = {}) => ({
      id: "aff_1",
      publicId: "AF-000010",
      slug: "nom-affaire",
      publicationStatus: "DRAFT",
      title: template.title,
      description: template.description,
      status: template.status,
      category: template.category,
      involvement: template.involvement,
      isRelatedToMandate: true,
      factsDate: new Date("2019-01-01T00:00:00Z"),
      court: template.court,
      sources: [{ url: template.sources[0].url }],
      events: template.events.map((e, i) => ({
        id: `ev_${i}`,
        type: e.type,
        date: new Date(`${e.date}T00:00:00Z`),
        datePrecision: "DAY",
        dateEnd: null,
        occurrence: e.occurrence,
        outcome: null,
        title: e.title,
        court: "court" in e ? e.court : null,
        description: null,
        sourceUrl: e.sourceUrl,
        sourceTitle: "sourceTitle" in e ? e.sourceTitle : null,
        sourceKind: e.sourceKind,
        incidental: false,
        corroborationUrl: null,
        status: "DRAFT",
      })),
      ...overrides,
    });

    beforeEach(() => {
      h.findPolitician.mockResolvedValue({
        id: "pol_1",
        slug: "prenom-nom",
        publicId: "PG-000123",
        fullName: "Prénom Nom",
        publicationStatus: "PUBLISHED",
      });
    });

    it("refuse une réimportation identique : rien à écrire", async () => {
      h.findMandates.mockResolvedValue([storedMandate()]);
      h.findAffairs.mockResolvedValue([storedAffair()]);
      const { report, resolved } = await analyzeFicheImport(parse(EXISTING));
      expect(report.changes.every((c) => c.action === "unchanged")).toBe(true);
      expect(report.errors).toEqual(["Rien à écrire : la fiche est déjà à jour."]);
      expect(resolved.mandates).toEqual([{ action: "unchanged" }]);
    });

    it("exige un motif pour corriger un mandat, puis prévoit la correction", async () => {
      h.findMandates.mockResolvedValue([storedMandate({ title: "Maire du IIIe" })]);
      const withoutReason = await analyzeFicheImport(parse(EXISTING));
      expect(withoutReason.report.errors.join(" ")).toContain("correctionReason");

      const input = parse(EXISTING);
      (input.mandates[0] as { correctionReason?: string }).correctionReason =
        "Intitulé officiel, procès-verbal de 1995";
      const { report, resolved } = await analyzeFicheImport(input);
      expect(report.errors).toEqual([]);
      expect(resolved.mandates[0]).toEqual({
        action: "update",
        mandateId: "m_1",
        expectedUpdatedAt: "2026-12-01T10:00:00.000Z",
      });
      expect(report.changes[0]).toMatchObject({
        scope: "mandat",
        action: "update",
        fields: [
          {
            field: "title",
            before: "Maire du IIIe",
            after: "Maire du 3e arrondissement de Paris",
          },
        ],
      });
    });

    it("met à jour une affaire en brouillon reconnue par son titre", async () => {
      h.findMandates.mockResolvedValue([storedMandate()]);
      h.findAffairs.mockResolvedValue([storedAffair({ status: "ENQUETE_PRELIMINAIRE" })]);
      const { report, resolved } = await analyzeFicheImport(parse(EXISTING));
      expect(report.errors).toEqual([]);
      expect(resolved.affairs[0]).toMatchObject({
        existing: { id: "aff_1", published: false },
        fields: ["status"],
        newSources: [],
        events: [{ action: "unchanged" }, { action: "unchanged" }],
      });
    });

    it("n'écrit jamais une affaire publiée : différences listées avec le lien d'édition", async () => {
      h.findMandates.mockResolvedValue([storedMandate()]);
      h.findAffairs.mockResolvedValue([
        storedAffair({ publicationStatus: "PUBLISHED", status: "ENQUETE_PRELIMINAIRE" }),
      ]);
      const { report, resolved } = await analyzeFicheImport(parse(EXISTING));
      expect(resolved.affairs[0]!.fields).toEqual([]);
      expect(report.changes.find((c) => c.scope === "affaire")).toMatchObject({
        action: "manual",
        href: "/admin/affaires/aff_1/edit",
      });
      expect(report.errors[0]).toContain("éléments publiés");
    });

    it("ajoute une source et une étape nouvelles, laisse une étape publiée", async () => {
      h.findMandates.mockResolvedValue([storedMandate()]);
      const stored = storedAffair({ sources: [] });
      stored.events = [
        { ...stored.events[0]!, title: "Autre titre" as never, status: "PUBLISHED" },
      ];
      h.findAffairs.mockResolvedValue([stored]);
      const { resolved } = await analyzeFicheImport(parse(EXISTING));
      expect(resolved.affairs[0]).toMatchObject({
        newSources: [0],
        events: [{ action: "manual" }, { action: "create" }],
      });
    });

    it("refuse une référence d'affaire absente de la fiche", async () => {
      h.findMandates.mockResolvedValue([storedMandate()]);
      const input = parse(EXISTING);
      (input.affairs[0] as { existing?: string }).existing = "AF-000999";
      const { report } = await analyzeFicheImport(input);
      expect(report.errors.join(" ")).toContain("AF-000999");
    });
  });

  it("bloque une fiche existante introuvable", async () => {
    h.findPolitician.mockResolvedValue(null);
    const { report } = await analyzeFicheImport(parse({ politician: { existing: "inconnu" } }));
    expect(report.errors).toHaveLength(1);
    expect(report.target).toBeNull();
  });
});
