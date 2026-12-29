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

  it("bloque un mandat déjà présent sur la fiche existante", async () => {
    h.findPolitician.mockResolvedValue({
      id: "pol_1",
      slug: "prenom-nom",
      publicId: "PG-000123",
      fullName: "Prénom Nom",
      publicationStatus: "PUBLISHED",
    });
    h.findMandates.mockResolvedValue([
      {
        type: "MAIRE_ARRONDISSEMENT",
        startDate: new Date("1995-07-03T00:00:00Z"),
        localData: { communeId: "75056" },
      },
    ]);
    const { report } = await analyzeFicheImport(parse({ politician: { existing: "PG-000123" } }));
    expect(report.errors.join(" ")).toContain("mandat 1");
  });

  it("bloque une fiche existante introuvable", async () => {
    h.findPolitician.mockResolvedValue(null);
    const { report } = await analyzeFicheImport(parse({ politician: { existing: "inconnu" } }));
    expect(report.errors).toHaveLength(1);
    expect(report.target).toBeNull();
  });
});
