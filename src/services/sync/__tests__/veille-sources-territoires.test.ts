import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  conseilAggregate: vi.fn(),
  importFindFirst: vi.fn(),
  importAggregate: vi.fn(),
  repereAggregate: vi.fn(),
  intercoAggregate: vi.fn(),
  evenementGroupBy: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    conseilMembre: { aggregate: h.conseilAggregate },
    repereImport: { findFirst: h.importFindFirst, aggregate: h.importAggregate },
    territoireRepere: { aggregate: h.repereAggregate },
    communeIntercommunalite: { aggregate: h.intercoAggregate },
    territoireEvenement: { groupBy: h.evenementGroupBy },
  },
}));

import {
  classifyVeille,
  findingsOf,
  runVeilleSourcesTerritoires,
  veilleMarkdown,
  type VeilleSourceCheck,
} from "@/services/sync/veille-sources-territoires";

const source = (over: Partial<VeilleSourceCheck>): VeilleSourceCheck => ({
  label: "Source",
  sourceDate: "2026-11-20",
  heldDate: "2026-11-20",
  action: "relancer",
  ...over,
});

describe("classement de la veille", () => {
  it("ne signale une source que si elle est plus récente que nos données", () => {
    const r = classifyVeille(
      [
        source({ label: "à jour" }),
        source({ label: "nouvelle", sourceDate: "2026-12-16" }),
        source({ label: "jamais importée", heldDate: null }),
        source({ label: "illisible", sourceDate: null, error: "HTTP 503" }),
      ],
      []
    );
    expect(r.newer.map((c) => c.label)).toEqual(["nouvelle", "jamais importée"]);
    expect(r.upToDate.map((c) => c.label)).toEqual(["à jour"]);
    expect(r.unreadable.map((c) => c.label)).toEqual(["illisible"]);
  });

  it("ne compte que les relectures non vides, et une source illisible n'est pas une alerte", () => {
    const r = classifyVeille(
      [source({ sourceDate: null, error: "HTTP 503" })],
      [
        {
          label: "CRC",
          count: 17,
          since: "2026-12-18",
          adminPath: "/admin/territoires/rapports-crc",
        },
        { label: "Veille", count: 0, since: null, adminPath: "/admin/territoires/veille" },
      ]
    );
    expect(r.reviews.map((x) => x.label)).toEqual(["CRC"]);
    expect(findingsOf(r)).toBe(1);
  });

  it("rend un rapport stable, avec les liens d'admin complets", () => {
    const r = classifyVeille(
      [source({ label: "OFGL", sourceDate: "2026-12-16", heldDate: "2026-11-29" })],
      [
        {
          label: "CRC",
          count: 2,
          since: "2026-12-18",
          adminPath: "/admin/territoires/rapports-crc",
        },
      ]
    );
    const md = veilleMarkdown(r, "https://poligraph.fr");
    expect(md).toContain("**OFGL** : publication du 2026-12-16, nos données du 2026-11-29.");
    expect(md).toContain("https://poligraph.fr/admin/territoires/rapports-crc");
    expect(veilleMarkdown(r, "https://poligraph.fr")).toBe(md);
  });
});

describe("lecture des sources", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    h.conseilAggregate.mockResolvedValue({ _max: { registerDate: new Date("2026-11-20") } });
    h.importFindFirst.mockResolvedValue({ importedAt: new Date("2026-11-29T10:00:00Z") });
    h.importAggregate.mockResolvedValue({ _count: { _all: 0 }, _min: { importedAt: null } });
    h.repereAggregate.mockResolvedValue({ _max: { periodEnd: new Date("2023-12-31") } });
    h.intercoAggregate.mockResolvedValue({ _max: { situationDate: new Date("2026-01-01") } });
    h.evenementGroupBy.mockResolvedValue([
      { type: "RAPPORT_CRC", _count: { _all: 17 }, _min: { createdAt: new Date("2026-12-18") } },
    ]);
  });

  afterEach(() => vi.unstubAllGlobals());

  it("isole une source en panne et n'écrit rien en base", async () => {
    fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
      if (url.includes("repertoire-national-des-elus")) {
        return Response.json({
          resources: [
            { title: "elus-maires-mai.csv", last_modified: "2026-11-20T10:00:00Z" },
            // A file Poligraph does not import never makes the register look newer.
            { title: "elus-senateurs-sen.csv", last_modified: "2026-12-20T10:00:00Z" },
          ],
        });
      }
      if (url.includes("data.ofgl.fr")) return Response.json({ results: [{ date: "2026-12-16" }] });
      if (url.includes("5cf8d9ed8b4c4110294c841d")) return new Response("down", { status: 503 });
      if (init?.method === "HEAD") return new Response(null, { status: 404 });
      throw new Error(`URL inattendue : ${url}`);
    });

    const r = await runVeilleSourcesTerritoires();
    expect(r.newer.map((c) => c.label)).toEqual([
      "Comptes des collectivités (OFGL, communes)",
      "Comptes des collectivités (OFGL, départements)",
      "Comptes des collectivités (OFGL, régions)",
      "Comptes des collectivités (OFGL, intercommunalités)",
    ]);
    expect(r.unreadable.map((c) => c.label)).toEqual([
      "Nitrates de l'eau du robinet (contrôle sanitaire)",
    ]);
    expect(r.upToDate.map((c) => c.label)).toContain(
      "Répertoire national des élus (maires et conseils)"
    );
    expect(r.reviews).toEqual([expect.objectContaining({ count: 17, since: "2026-12-18" })]);
  });

  it("compare chaque échelle des comptes à son propre import", async () => {
    fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
      if (init?.method === "HEAD") return new Response(null, { status: 404 });
      if (url.includes("data.ofgl.fr")) return Response.json({ results: [{ date: "2026-12-16" }] });
      return Response.json({ resources: [] });
    });
    // The communes were imported after the publication, the departments before it.
    h.importFindFirst.mockImplementation(
      async ({ where }: { where: { source: { resourceUrl: { in: string[] } } } }) => {
        const url = where.source.resourceUrl.in[0] ?? "";
        return { importedAt: new Date(url.includes("communes") ? "2026-12-20" : "2026-11-29") };
      }
    );
    const r = await runVeilleSourcesTerritoires();
    const comptes = r.newer.filter((c) => c.label.startsWith("Comptes"));
    expect(comptes.map((c) => c.label)).not.toContain("Comptes des collectivités (OFGL, communes)");
    expect(comptes.map((c) => c.label)).toContain("Comptes des collectivités (OFGL, départements)");
  });

  it("tient pour illisible une source qui répond 503, jamais pour à jour", async () => {
    fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
      if (init?.method === "HEAD") return new Response(null, { status: 503 });
      return Response.json({ resources: [], results: [] });
    });
    const r = await runVeilleSourcesTerritoires();
    const labels = r.unreadable.map((c) => c.label);
    expect(labels).toContain("Structure par âge (recensement INSEE)");
    expect(labels).toContain("Intercommunalités au 1er janvier (INSEE)");
    expect(r.upToDate.map((c) => c.label)).not.toContain("Structure par âge (recensement INSEE)");
  });

  it("repère un nouveau millésime du recensement par le fichier de l'année suivante", async () => {
    fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
      if (init?.method === "HEAD") {
        return new Response(null, { status: url.includes("AGESEX_PRINC_2024") ? 200 : 404 });
      }
      return Response.json({ resources: [], results: [] });
    });
    const r = await runVeilleSourcesTerritoires();
    expect(r.newer.find((c) => c.label.startsWith("Structure par âge"))?.sourceDate).toBe(
      "2024-12-31"
    );
  });
});
