import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  findFirst: vi.fn(),
  findUnique: vi.fn(),
  updateMany: vi.fn(),
  audit: vi.fn(),
  revalidate: vi.fn(),
  ordre: [] as string[],
}));

vi.mock("@/lib/db", () => {
  const db = {
    territoireEvenement: {
      findFirst: h.findFirst,
      findUnique: h.findUnique,
      updateMany: h.updateMany,
    },
    auditLog: { create: h.audit },
    $transaction: async (fn: (tx: unknown) => unknown) => fn(db),
  };
  return { db };
});
vi.mock("@/lib/cache", () => ({ revalidateTags: h.revalidate }));

import { veilleRelectureSchema } from "@/lib/security/schemas/veille-relecture";
import { veilleDedupeKey } from "../veille";
import { traiterBrouillonVeille } from "../veille-relecture";

const META = { ip: "127.0.0.1", userAgent: "test" };
const brouillon = (over = {}) => ({
  status: "DRAFT",
  type: "BUDGET_ADOPTE",
  territoryType: "DEP",
  territoryCode: "29",
  payload: { exercice: 2027, conseil: "DEPARTEMENTAL" },
  sourceUrl: "https://www.ccomptes.fr/fr/publications/x",
  ...over,
});
const PUBLIER = { action: "PUBLIER", reviewedBy: "Lamine" } as const;
const REJETER = { action: "REJETER", motif: "FAIT_ABSENT" } as const;

beforeEach(() => {
  vi.clearAllMocks();
  h.ordre.length = 0;
  h.findFirst.mockResolvedValue(brouillon());
  h.findUnique.mockResolvedValue(null);
  h.updateMany.mockImplementation(async () => (h.ordre.push("écriture"), { count: 1 }));
  h.audit.mockImplementation(async () => void h.ordre.push("audit"));
  h.revalidate.mockImplementation(() => void h.ordre.push("cache"));
});

describe("traiterBrouillonVeille", () => {
  it("ne lit que les événements écrits par la veille", async () => {
    await traiterBrouillonVeille("e1", PUBLIER, META);
    expect(h.findFirst.mock.calls[0]?.[0].where).toEqual({
      id: "e1",
      dedupeKey: { startsWith: "veille:" },
    });
  });

  it("publie, nomme le relecteur dans l'audit, puis rafraîchit le seul tag du territoire", async () => {
    expect(await traiterBrouillonVeille("e1", PUBLIER, META)).toEqual({ ok: true, id: "e1" });
    expect(h.updateMany.mock.calls[0]?.[0]).toEqual({
      where: { id: "e1", status: "DRAFT", territoryType: "DEP", territoryCode: "29" },
      data: { status: "PUBLISHED" },
    });
    expect(h.audit.mock.calls[0]?.[0].data).toMatchObject({
      action: "PUBLIER",
      entityType: "TerritoireEvenement",
      entityId: "e1",
      changes: { from: "DRAFT", to: "PUBLISHED", reviewedBy: "Lamine", territoryCode: "29" },
      ipAddress: META.ip,
    });
    expect(h.revalidate).toHaveBeenCalledExactlyOnceWith(["territoire:29"]);
    expect(h.ordre).toEqual(["écriture", "audit", "cache"]);
  });

  it("rafraîchit le tag d'une région sous sa forme propre", async () => {
    h.findFirst.mockResolvedValue(
      brouillon({
        territoryType: "REG",
        territoryCode: "53",
        type: "SEANCE_CONSEIL",
        payload: { conseil: "REGIONAL" },
      })
    );
    await traiterBrouillonVeille("e1", PUBLIER, META);
    expect(h.revalidate).toHaveBeenCalledExactlyOnceWith(["territoire:region-53"]);
  });

  it("refuse de publier un contenu que le fil ne saurait pas afficher", async () => {
    h.findFirst.mockResolvedValue(brouillon({ payload: { exercice: "2027" } }));
    expect(await traiterBrouillonVeille("e1", PUBLIER, META)).toMatchObject({ httpStatus: 409 });
    expect(h.updateMany).not.toHaveBeenCalled();
    expect(h.revalidate).not.toHaveBeenCalled();
  });

  it("rejette avec son motif, sans toucher au cache", async () => {
    await traiterBrouillonVeille("e1", { ...REJETER, detail: "Séance reportée" }, META);
    expect(h.updateMany.mock.calls[0]?.[0].data).toEqual({ status: "REJECTED" });
    expect(h.audit.mock.calls[0]?.[0].data.changes).toEqual({
      from: "DRAFT",
      to: "REJECTED",
      motif: "FAIT_ABSENT",
      detail: "Séance reportée",
    });
    expect(h.revalidate).not.toHaveBeenCalled();
  });

  it("corrige le territoire : le conseil et la clé d'idempotence suivent, l'ancien reste dans l'audit", async () => {
    // The key the watch would compute if it sent the same fact for the corrected territory.
    const cle = veilleDedupeKey({
      territoryType: "REG",
      territoryCode: "53",
      sourceUrl: brouillon().sourceUrl,
      evenement: { type: "BUDGET_ADOPTE" },
    });
    const r = await traiterBrouillonVeille(
      "e1",
      { action: "RATTACHER", territoryType: "REG", territoryCode: "53" },
      META
    );
    expect(r.ok).toBe(true);
    expect(h.updateMany.mock.calls[0]?.[0].data).toEqual({
      territoryType: "REG",
      territoryCode: "53",
      dedupeKey: cle,
      payload: { exercice: 2027, conseil: "REGIONAL" },
    });
    expect(h.findUnique.mock.calls[0]?.[0].where).toEqual({ dedupeKey: cle });
    expect(h.audit.mock.calls[0]?.[0].data.changes).toEqual({
      from: { territoryType: "DEP", territoryCode: "29" },
      to: { territoryType: "REG", territoryCode: "53" },
    });
    expect(h.revalidate).not.toHaveBeenCalled();
  });

  it("refuse un rattachement vers un fait déjà connu du territoire, ou vers le même territoire", async () => {
    h.findUnique.mockResolvedValueOnce({ id: "e0" });
    expect(
      await traiterBrouillonVeille(
        "e1",
        { action: "RATTACHER", territoryType: "REG", territoryCode: "53" },
        META
      )
    ).toMatchObject({ httpStatus: 409 });
    expect(
      await traiterBrouillonVeille(
        "e1",
        { action: "RATTACHER", territoryType: "DEP", territoryCode: "29" },
        META
      )
    ).toMatchObject({ httpStatus: 400 });
    expect(h.updateMany).not.toHaveBeenCalled();
  });

  it("refuse un territoire inconnu et une source qui n'est pas admise pour le nouveau", async () => {
    const rattacher = (territoryCode: string) =>
      traiterBrouillonVeille(
        "e1",
        { action: "RATTACHER", territoryType: "DEP", territoryCode },
        META
      );
    expect(await rattacher("96")).toMatchObject({ httpStatus: 400 });
    h.findFirst.mockResolvedValue(brouillon({ sourceUrl: "https://www.finistere.fr/seance" }));
    expect(await rattacher("55")).toMatchObject({ httpStatus: 400 });
    expect(h.updateMany).not.toHaveBeenCalled();
  });

  it("ne touche ni à un événement publié, ni à un inconnu, ni à un changement concurrent", async () => {
    h.findFirst.mockResolvedValueOnce(brouillon({ status: "PUBLISHED" }));
    expect(await traiterBrouillonVeille("e1", REJETER, META)).toMatchObject({ httpStatus: 409 });
    h.findFirst.mockResolvedValueOnce(null);
    expect(await traiterBrouillonVeille("e1", REJETER, META)).toMatchObject({ httpStatus: 404 });
    h.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await traiterBrouillonVeille("e1", PUBLIER, META)).toMatchObject({ httpStatus: 409 });
    expect(h.audit).not.toHaveBeenCalled();
    expect(h.revalidate).not.toHaveBeenCalled();
  });
});

describe("veilleRelectureSchema", () => {
  it.each([
    ["une action inconnue", { action: "FORCER" }],
    ["une publication sans relecteur", { action: "PUBLIER", reviewedBy: " " }],
    ["un rejet sans motif", { action: "REJETER" }],
    ["un motif hors liste", { action: "REJETER", motif: "PARCE_QUE" }],
    ["une commune", { action: "RATTACHER", territoryType: "COM", territoryCode: "29019" }],
    ["un champ en trop", { ...PUBLIER, status: "PUBLISHED" }],
  ])("refuse %s", (_cas, body) => {
    expect(veilleRelectureSchema.safeParse(body).success).toBe(false);
  });

  it("accepte les trois actions", () => {
    for (const body of [
      PUBLIER,
      REJETER,
      { action: "RATTACHER", territoryType: "DEP", territoryCode: "2A" },
    ]) {
      expect(veilleRelectureSchema.safeParse(body).success).toBe(true);
    }
  });
});
