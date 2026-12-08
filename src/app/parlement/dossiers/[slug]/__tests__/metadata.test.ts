import { describe, it, expect, vi, beforeEach } from "vitest";

// The lookup tries findUnique (slug, id, externalId) then findFirst (number).
const findUnique = vi.fn();
const findFirst = vi.fn();
const findMany = vi.fn();
vi.mock("@/lib/db", () => ({
  db: {
    legislativeDossier: {
      findUnique: () => findUnique(),
      findFirst: () => findFirst(),
      findMany: (...args: unknown[]) => findMany(...args),
    },
    legislativeDossierAlias: { findFirst: vi.fn().mockResolvedValue(null) },
  },
}));
const amendmentTotal = vi.fn(() => 0);
const programmes = vi.fn((): unknown[] => []);
vi.mock("@/lib/data/dossier-amendments", () => ({
  getAmendmentStats: vi.fn(async () => ({ total: amendmentTotal(), byStatus: {} })),
  getCuratedAmendments: vi.fn(async () => []),
}));
vi.mock("@/lib/data/dossier-programmes", () => ({
  getDossierProgrammes: vi.fn(async () => programmes()),
}));

/** A dossier that was voted on: indexable, so the cases below test the other metadata. */
const voted = { scrutins: [{ slug: "s" }], adoptionDate: null, timeline: [{ code: "AN1" }] };

import { generateMetadata } from "@/app/parlement/dossiers/[slug]/page";

const metadataFor = (slug: string) => generateMetadata({ params: Promise.resolve({ slug }) });

beforeEach(() => {
  findUnique.mockReset();
  findFirst.mockReset();
  findFirst.mockResolvedValue(null);
  findMany.mockReset().mockResolvedValue([]);
  amendmentTotal.mockReturnValue(0);
  programmes.mockReturnValue([]);
});

describe("/parlement/dossiers/[slug] metadata", () => {
  it("conserve le titre officiel sans principal, quel que soit l’ordre des alias", async () => {
    for (const aliases of [
      [],
      [{ label: "Usage A", isPreferred: false }],
      [
        { label: "Usage B", isPreferred: false },
        { label: "Usage A", isPreferred: false },
      ],
    ]) {
      findUnique.mockResolvedValue({
        ...voted,
        title: "Titre officiel",
        slug: "officiel",
        aliases,
      });
      expect((await metadataFor("officiel")).title).toBe("Titre officiel");
    }
  });

  it("ne choisit aucun dossier en cas d’homonymie et désindexe la désambiguïsation", async () => {
    findUnique.mockResolvedValue(null);
    findMany.mockResolvedValue([
      { id: "a", slug: "a" },
      { id: "b", slug: "b" },
    ]);
    const metadata = await metadataFor("loi-partagee");
    expect(metadata.robots).toEqual({ index: false, follow: true });
    expect(metadata.alternates?.canonical).toBeUndefined();
    expect(findUnique).toHaveBeenCalledTimes(3);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { aliases: { some: { normalizedLabel: "partagee", status: "PUBLISHED" } } },
      })
    );
  });

  it("résout un alias publié unique vers le canonique", async () => {
    findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ ...voted, slug: "canonique", title: "Officiel", aliases: [] });
    findMany.mockResolvedValue([{ id: "a", slug: "canonique" }]);
    expect((await metadataFor("loi-unique")).alternates?.canonical).toBe(
      "/parlement/dossiers/canonique"
    );
  });
  it("noindex un dossier inexistant au lieu de l'offrir à l'indexation", async () => {
    findUnique.mockResolvedValue(null);

    const m = await metadataFor("x-bidon");

    expect(m.title).toBe("Dossier non trouvé");
    expect(m.robots).toEqual({ index: false, follow: true });
  });

  it("laisse intacte la metadata d'un dossier existant", async () => {
    findUnique.mockResolvedValue({
      ...voted,
      slug: "dossier-reel",
      title: "Titre du dossier",
      summary: "Résumé du dossier législatif.",
      number: "PPL 3196",
      externalId: "DLR5L17N12345",
      aliases: [],
    });

    const m = await metadataFor("dossier-reel");

    expect(m.title).toBe("Titre du dossier");
    expect(m.description).toBe("Résumé du dossier législatif.");
    expect(m.alternates?.canonical).toBe("/parlement/dossiers/dossier-reel");
    expect(m.robots).toBeUndefined();
  });

  it("utilise le nom d’usage publié tout en conservant l’intitulé officiel", async () => {
    findUnique.mockResolvedValue({
      ...voted,
      slug: "dossier-reel",
      title: "Proposition de loi visant à protéger les exploitations agricoles",
      summary: "Résumé du dossier législatif.",
      number: "PPL 123",
      externalId: "DLR5L17N12345",
      aliases: [{ label: "Loi Duplomb", isPreferred: true }],
    });

    const m = await metadataFor("dossier-reel");

    expect(m.title).toBe(
      "Loi Duplomb | Proposition de loi visant à protéger les exploitations agricoles"
    );
    expect(m.alternates?.canonical).toBe("/parlement/dossiers/dossier-reel");
  });

  describe("indexation (isIndexableDossier)", () => {
    const filedOnly = {
      slug: "depose",
      title: "Proposition de loi déposée",
      summary: "Résumé généré.",
      number: "PPL 1",
      externalId: "DLR5L17N1",
      aliases: [],
      scrutins: [],
      adoptionDate: null,
      timeline: [{ code: "AN1" }],
    };

    it("retire de l'index un dossier déposé sans suite, en gardant son canonique", async () => {
      findUnique.mockResolvedValue(filedOnly);
      const m = await metadataFor("depose");
      expect(m.robots).toEqual({ index: false, follow: true });
      expect(m.alternates?.canonical).toBe("/parlement/dossiers/depose");
    });

    it("indexe le même dossier dès qu'un amendement ou une mesure 2027 s'y rattache", async () => {
      findUnique.mockResolvedValue(filedOnly);
      amendmentTotal.mockReturnValue(3);
      expect((await metadataFor("depose")).robots).toBeUndefined();
      amendmentTotal.mockReturnValue(0);
      programmes.mockReturnValue([{ slug: "mesure" }]);
      expect((await metadataFor("depose")).robots).toBeUndefined();
    });

    it("indexe un dossier adopté ou passé au Sénat", async () => {
      findUnique.mockResolvedValue({ ...filedOnly, adoptionDate: new Date("2026-06-01") });
      expect((await metadataFor("depose")).robots).toBeUndefined();
      findUnique.mockResolvedValue({ ...filedOnly, timeline: [{ code: "AN1" }, { code: "SN1" }] });
      expect((await metadataFor("depose")).robots).toBeUndefined();
    });
  });
});
