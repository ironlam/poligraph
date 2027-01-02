import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const communeFind = vi.fn();
const count = vi.fn();
const findMany = vi.fn();
const create = vi.fn();
const auditCreate = vi.fn();
const executeRaw = vi.fn();
const tx = {
  territoireEvenement: { count, findMany, create },
  auditLog: { create: auditCreate },
  $executeRaw: executeRaw,
};
vi.mock("@/lib/db", () => ({
  db: {
    commune: { findUnique: communeFind },
    $transaction: (run: (client: typeof tx) => Promise<unknown>) => run(tx),
  },
}));
vi.mock("@/lib/cache", () => ({ purgeCommunePages: vi.fn() }));

const { POST } = await import("../route");
const { CONSEIL_SIGNALEMENT_CAP_HEURE, CONSEIL_BROUILLONS_PAR_COMMUNE } =
  await import("@/config/conseil-municipal");

function request(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("https://poligraph.fr/api/feedback/conseil", {
    method: "POST",
    headers: { "content-type": "application/json", host: "poligraph.fr", ...headers },
    body: JSON.stringify(body),
  });
}

const context = { params: Promise.resolve({}) };

const valid = {
  commune: "78498",
  seance: "2026-12-10",
  documents: {
    PROCES_VERBAL: "https://www.ville-poissy.fr/pv-10-12-2026.pdf#page=2",
    LISTE_DELIBERATIONS: "https://www.ville-poissy.fr/liste.pdf",
  },
  delaiMs: 45_000,
};

describe("POST /api/feedback/conseil", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    communeFind.mockResolvedValue({ id: "78498", population: 37_000, departmentCode: "78" });
    count.mockResolvedValue(0);
    findMany.mockResolvedValue([]);
    create.mockImplementation(async () => ({ id: `evt${create.mock.calls.length}` }));
  });

  it("dépose un brouillon par document, sans fragment ni donnée du contributeur", async () => {
    const response = await POST(request(valid, { origin: "https://poligraph.fr" }), context);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, crees: 2, connus: 0 });
    expect(create).toHaveBeenCalledTimes(2);
    const first = create.mock.calls[0]![0].data;
    expect(first).toMatchObject({
      type: "DOCUMENT_CONSEIL_MUNICIPAL",
      territoryType: "COM",
      territoryCode: "78498",
      status: "DRAFT",
      payload: { document: "LISTE_DELIBERATIONS" },
      sourceLabel: "Liste des délibérations (ville-poissy.fr)",
    });
    expect(first.dedupeKey).toMatch(
      /^citoyen:conseil:78498:2026-12-10:LISTE_DELIBERATIONS:[0-9a-f]{32}$/
    );
    expect(create.mock.calls[1]![0].data.sourceUrl).toBe(
      "https://www.ville-poissy.fr/pv-10-12-2026.pdf"
    );
    expect(auditCreate.mock.calls[0]![0].data).not.toHaveProperty("ipAddress");
  });

  it("ne redépose pas un lien déjà connu", async () => {
    findMany.mockImplementation(async ({ where }) =>
      where.dedupeKey.in.slice(0, 1).map((dedupeKey: string) => ({ dedupeKey }))
    );
    const response = await POST(request(valid), context);
    expect(await response.json()).toMatchObject({ crees: 1, connus: 1 });
  });

  it("répond comme un succès sans rien écrire quand le champ piège est rempli", async () => {
    const response = await POST(request({ ...valid, website: "x" }), context);
    expect(response.status).toBe(200);
    expect(communeFind).not.toHaveBeenCalled();
  });

  it("répond comme un succès sans rien écrire quand le formulaire part trop vite", async () => {
    const response = await POST(request({ ...valid, delaiMs: 400 }), context);
    expect(response.status).toBe(200);
    expect(create).not.toHaveBeenCalled();
  });

  it("refuse une autre origine", async () => {
    const response = await POST(request(valid, { origin: "https://evil.example" }), context);
    expect(response.status).toBe(403);
  });

  it.each([
    "http://www.ville-poissy.fr/pv.pdf",
    "https://127.0.0.1/pv.pdf",
    "https://user:pass@ville.fr/pv.pdf",
    "https://localhost/pv.pdf",
    "javascript:alert(1)",
  ])("refuse l'adresse %s", async (url) => {
    const response = await POST(request({ ...valid, documents: { PROCES_VERBAL: url } }), context);
    expect(response.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("exige au moins un document", async () => {
    const response = await POST(request({ ...valid, documents: {} }), context);
    expect(response.status).toBe(400);
  });

  it("refuse une commune hors de l'essai", async () => {
    communeFind.mockResolvedValue({ id: "29019", population: 4_000, departmentCode: "29" });
    const response = await POST(request(valid), context);
    expect(response.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("refuse une séance future, sauf pour un ordre du jour seul", async () => {
    const future = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const refus = await POST(request({ ...valid, seance: future }), context);
    expect(refus.status).toBe(400);

    const agenda = await POST(
      request({
        ...valid,
        seance: future,
        documents: { ORDRE_DU_JOUR: "https://www.ville-poissy.fr/odj.pdf" },
      }),
      context
    );
    expect(agenda.status).toBe(200);
  });

  it("s'arrête au plafond global", async () => {
    count.mockResolvedValueOnce(CONSEIL_SIGNALEMENT_CAP_HEURE);
    const response = await POST(request(valid), context);
    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("3600");
    expect(create).not.toHaveBeenCalled();
  });

  it("s'arrête quand la commune a trop de brouillons en attente", async () => {
    count.mockResolvedValueOnce(0).mockResolvedValueOnce(CONSEIL_BROUILLONS_PAR_COMMUNE);
    const response = await POST(request(valid), context);
    expect(response.status).toBe(503);
    expect(create).not.toHaveBeenCalled();
  });

  it("refuse tout l'envoi plutôt que d'en garder une partie quand la file déborde", async () => {
    count.mockResolvedValueOnce(0).mockResolvedValueOnce(CONSEIL_BROUILLONS_PAR_COMMUNE - 1);
    const response = await POST(request(valid), context);
    expect(response.status).toBe(503);
    expect(create).not.toHaveBeenCalled();
  });

  it("compte l'envoi dans le plafond global avant d'écrire", async () => {
    count.mockResolvedValueOnce(CONSEIL_SIGNALEMENT_CAP_HEURE - 1);
    const response = await POST(request(valid), context);
    expect(response.status).toBe(503);
    expect(create).not.toHaveBeenCalled();
  });
});
