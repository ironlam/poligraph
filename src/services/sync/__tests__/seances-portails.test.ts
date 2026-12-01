import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ lignes: vi.fn(), findMany: vi.fn(), creer: vi.fn() }));
vi.mock("@/lib/api/portail-donnees", () => ({ fetchLignesPortail: h.lignes }));
vi.mock("@/lib/db", () => ({ db: { territoireEvenement: { findMany: h.findMany } } }));
vi.mock("@/lib/territoires/veille", async (original) => ({
  ...(await original<typeof import("@/lib/territoires/veille")>()),
  creerBrouillonVeille: h.creer,
}));

import { VEILLE_PORTAILS } from "@/config/veille-portails";
import { veilleDedupeKey } from "@/lib/territoires/veille";
import { syncSeancesPortails } from "../seances-portails";

const HIER = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

beforeEach(() => {
  vi.clearAllMocks();
  h.lignes.mockImplementation(async (fiche) =>
    fiche.territoire === "REG:24" ? [{ delib_date: HIER, delib_objet: "Rapport" }] : []
  );
  h.findMany.mockResolvedValue([]);
  h.creer.mockResolvedValue({ statut: "CREE", id: "e1" });
});

describe("syncSeancesPortails", () => {
  it("n'écrit rien en aperçu et liste le fait comme nouveau", async () => {
    const r = await syncSeancesPortails({ dryRun: true, pauseMs: 0 });
    expect(r.portailsLus).toBe(VEILLE_PORTAILS.length);
    expect(r.evenements).toMatchObject([
      {
        territoryCode: "24",
        occurredOn: HIER,
        evenement: { type: "SEANCE_CONSEIL" },
        issue: "NOUVEAU",
      },
    ]);
    expect(h.creer).not.toHaveBeenCalled();
    expect(r.written).toBe(0);
  });

  it("écrit un brouillon au titre de la synchro, par le service commun", async () => {
    const r = await syncSeancesPortails({ dryRun: false, pauseMs: 0 });
    expect(r.written).toBe(1);
    expect(r.evenements[0]?.issue).toBe("ECRIT");
    expect(h.creer).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ territoryType: "REG", territoryCode: "24" }),
      expect.any(Object),
      "synchro"
    );
  });

  it("ne réécrit pas un fait déjà en base", async () => {
    const [connu] = (await syncSeancesPortails({ dryRun: true, pauseMs: 0 })).evenements;
    h.findMany.mockResolvedValue([{ dedupeKey: veilleDedupeKey(connu!) }]);
    const r = await syncSeancesPortails({ dryRun: false, pauseMs: 0 });
    expect(r.evenements[0]?.issue).toBe("DEJA_EN_BASE");
    expect(h.creer).not.toHaveBeenCalled();
  });

  it("continue quand un portail tombe, et dit lequel", async () => {
    h.lignes.mockImplementation(async (fiche) => {
      if (fiche.territoire === "REG:11") throw new Error("503");
      return [];
    });
    const r = await syncSeancesPortails({ dryRun: true, pauseMs: 0 });
    expect(r.portailsLus).toBe(VEILLE_PORTAILS.length - 1);
    expect(r.portailsEnErreur).toEqual([expect.stringContaining("data.iledefrance.fr")]);
  });

  it("signale un refus du service sans le compter comme écrit", async () => {
    h.creer.mockResolvedValue({ statut: "SOURCE_REFUSEE" });
    const r = await syncSeancesPortails({ dryRun: false, pauseMs: 0 });
    expect(r.evenements[0]?.issue).toBe("REFUSE");
    expect(r.written).toBe(0);
  });

  it("lit quelques jours avant la fenêtre demandée", async () => {
    await syncSeancesPortails({
      dryRun: true,
      pauseMs: 0,
      depuis: new Date("2026-10-15T00:00:00Z"),
    });
    expect(h.lignes.mock.calls[0]?.[1]).toBe("2026-10-08");
  });
});
