import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  analyze: vi.fn(),
  createPolitician: vi.fn(),
  createMandate: vi.fn(),
  resolve: vi.fn(),
  createAffair: vi.fn(),
  createEvent: vi.fn(),
  audit: vi.fn(),
  membership: vi.fn(),
  updatePolitician: vi.fn(),
  queryRaw: vi.fn(),
  refresh: vi.fn(),
  invalidate: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: { $transaction: h.transaction } }));
vi.mock("../analyze", () => ({ analyzeFicheImport: h.analyze }));
vi.mock("@/lib/politicians/create-draft", () => ({
  createDraftPoliticianInTx: h.createPolitician,
}));
vi.mock("@/lib/mandates/create-local", () => ({ createLocalMandateInTx: h.createMandate }));
vi.mock("@/services/affairs/create-manual", () => ({
  resolveManualAffair: h.resolve,
  createManualDraftAffairInTx: h.createAffair,
}));
vi.mock("@/services/affairs/events/service", () => ({ createDraftEventInTx: h.createEvent }));
vi.mock("@/lib/politicians/profile-snapshot/request", () => ({
  requestProfileRefresh: h.refresh,
}));
vi.mock("@/lib/cache", () => ({ invalidateEntity: h.invalidate }));

import { applyFicheImport } from "../apply";
import type { FicheImport } from "@/lib/fiche-import/schema";

const META = { ip: "1.2.3.4", userAgent: "vitest" };
const tx = {
  auditLog: { create: h.audit },
  partyMembership: { create: h.membership },
  politician: { update: h.updatePolitician },
  $queryRaw: h.queryRaw,
};

const mandate = {
  type: "MAIRE_ARRONDISSEMENT",
  title: "Maire du 3e arrondissement de Paris",
  institution: "Mairie du 3e arrondissement",
  communeId: "75056",
  startDate: "1995-07-03",
  endDate: "2020-07-11",
  isCurrent: false,
  sourceUrl: "https://www.liberation.fr/a",
} as FicheImport["mandates"][number];

const event = {
  type: "MISE_EN_EXAMEN",
  date: new Date("2020-10-09T00:00:00Z"),
  datePrecision: "DAY",
  dateEnd: null,
  occurrence: "HELD",
  outcome: null,
  title: "Mise en examen",
  court: null,
  description: null,
  sourceUrl: "https://www.lemonde.fr/a",
  sourceTitle: null,
  sourceKind: "PRESS",
  corroborationUrl: null,
};

const affair = {
  title: "Procès",
  description: "Faits sourcés",
  status: "RENVOI_TRIBUNAL",
  category: "AGRESSION_SEXUELLE",
  sources: [
    {
      url: "https://www.lemonde.fr/a",
      title: "t",
      publisher: "Le Monde",
      publishedAt: "2025-02-18",
    },
  ],
  events: [event],
} as unknown as FicheImport["affairs"][number];

function input(overrides: Partial<FicheImport> = {}): FicheImport {
  return {
    format: "poligraph-fiche/1",
    politician: {
      firstName: "Pierre",
      lastName: "Exemple",
      party: { ref: "PS", startDate: "1971-01-01", endDate: null },
    },
    mandates: [mandate],
    affairs: [affair],
    ...overrides,
  } as FicheImport;
}

const okReport = {
  notices: [],
  errors: [],
  warnings: [],
  target: { kind: "new", fullName: "Pierre Exemple", homonyms: [] },
  counts: { mandates: 1, affairs: 1, sources: 1, events: 1 },
};

beforeEach(() => {
  vi.clearAllMocks();
  h.transaction.mockImplementation(async (fn) => fn(tx));
  h.analyze.mockResolvedValue({
    report: okReport,
    resolved: { existing: null, party: { id: "party_ps", shortName: "PS" } },
  });
  h.createPolitician.mockResolvedValue({
    kind: "created",
    politician: { id: "pol_new", slug: "pierre-exemple", publicId: "PG-000999" },
  });
  h.createMandate.mockResolvedValue({ kind: "created", mandate: { id: "m1" } });
  h.resolve.mockResolvedValue({ decisionId: "dec_1", manualOverride: false, warning: null });
  h.createAffair.mockResolvedValue({ id: "aff_1", title: "Procès" });
  h.createEvent.mockResolvedValue({ ok: true, eventId: "ev_1" });
  h.membership.mockResolvedValue({ id: "mem_1" });
});

describe("applyFicheImport", () => {
  it("écrit la fiche, le parti, les mandats, l'affaire et ses étapes dans une seule transaction", async () => {
    const result = await applyFicheImport(input(), [], ["hom_1"], META);

    expect(result.kind).toBe("imported");
    expect(h.transaction).toHaveBeenCalledOnce();
    expect(h.createPolitician).toHaveBeenCalledWith(
      tx,
      { firstName: "Pierre", lastName: "Exemple", acknowledgedHomonymIds: ["hom_1"] },
      META
    );
    expect(h.membership).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ politicianId: "pol_new", partyId: "party_ps" }),
      })
    );
    expect(h.updatePolitician).toHaveBeenCalledWith({
      where: { id: "pol_new" },
      data: { currentPartyId: "party_ps" },
    });
    expect(h.createMandate).toHaveBeenCalledWith(tx, "pol_new", mandate, META);
    expect(h.createAffair).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ politicianId: "pol_new", title: "Procès" }),
      { id: "pol_new", slug: "pierre-exemple", fullName: "Pierre Exemple", created: true },
      expect.objectContaining({ decisionId: "dec_1" }),
      META
    );
    expect(h.createAffair.mock.calls[0]![1]).not.toHaveProperty("events");
    expect(h.createEvent).toHaveBeenCalledWith(tx, "aff_1", event, META);
    expect(h.audit).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: "IMPORT" }) })
    );
  });

  it("ne demande aucun recalcul public pour une nouvelle fiche en brouillon", async () => {
    await applyFicheImport(input(), [], [], META);
    expect(h.refresh).not.toHaveBeenCalled();
    expect(h.invalidate).not.toHaveBeenCalled();
  });

  it("recalcule la fiche existante quand des mandats y sont ajoutés", async () => {
    h.analyze.mockResolvedValue({
      report: okReport,
      resolved: { existing: { id: "pol_1", slug: "pierre-exemple" }, party: null },
    });
    h.queryRaw.mockResolvedValue([{ id: "pol_1", slug: "pierre-exemple", fullName: "P E" }]);

    const result = await applyFicheImport(
      input({ politician: { existing: "PG-000001" } } as Partial<FicheImport>),
      [],
      [],
      META
    );

    expect(result.kind).toBe("imported");
    expect(h.createPolitician).not.toHaveBeenCalled();
    expect(h.refresh).toHaveBeenCalledWith({ politicianIds: ["pol_1"] }, "admin:import-fiche");
    expect(h.invalidate).toHaveBeenCalledWith("politician", "pierre-exemple");
  });

  it("n'écrit rien et ne lance pas le résolveur quand la vérification trouve une erreur", async () => {
    h.analyze.mockResolvedValue({
      report: { ...okReport, errors: ["mandat 1 : aucune commune"] },
      resolved: { existing: null, party: null },
    });
    const result = await applyFicheImport(input(), [], [], META);
    expect(result).toMatchObject({ kind: "refused" });
    expect(h.resolve).not.toHaveBeenCalled();
    expect(h.transaction).not.toHaveBeenCalled();
  });

  it("annule tout si un mandat est refusé dans la transaction", async () => {
    h.createMandate.mockResolvedValue({ kind: "duplicate", mandateId: "m0" });
    const result = await applyFicheImport(input(), [], [], META);
    expect(result.kind).toBe("refused");
    if (result.kind === "refused") expect(result.report.errors[0]).toContain("mandat 1");
    expect(h.createAffair).not.toHaveBeenCalled();
  });

  it("annule tout si un homonyme est apparu depuis la vérification", async () => {
    h.createPolitician.mockResolvedValue({ kind: "unseen-homonyms", homonyms: [] });
    const result = await applyFicheImport(input(), [], [], META);
    expect(result.kind).toBe("refused");
    expect(h.createMandate).not.toHaveBeenCalled();
  });

  it("annule tout si une étape est refusée", async () => {
    h.createEvent.mockResolvedValue({ ok: false, reason: "invalid", messages: ["date"] });
    const result = await applyFicheImport(input(), [], [], META);
    expect(result).toMatchObject({ kind: "refused" });
    if (result.kind === "refused") expect(result.report.errors[0]).toContain("étape 1");
  });

  it("laisse remonter une panne qui n'est pas un refus", async () => {
    h.createAffair.mockRejectedValue(new Error("connexion perdue"));
    await expect(applyFicheImport(input(), [], [], META)).rejects.toThrow("connexion perdue");
  });
});
