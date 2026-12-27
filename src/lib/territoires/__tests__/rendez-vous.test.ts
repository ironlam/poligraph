import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  candidacy: vi.fn(),
  communes: vi.fn(),
  findUnique: vi.fn(),
  findFirst: vi.fn(),
  create: vi.fn(),
  updateMany: vi.fn(),
  audit: vi.fn(),
  lock: vi.fn(),
  revalidateTags: vi.fn(),
}));

vi.mock("@/lib/db", () => {
  const db = {
    candidacy: { findFirst: h.candidacy },
    commune: { findMany: h.communes },
    territoireEvenement: {
      findUnique: h.findUnique,
      findFirst: h.findFirst,
      create: h.create,
      updateMany: h.updateMany,
    },
    auditLog: { create: h.audit },
    $executeRaw: h.lock,
    $transaction: (fn: (tx: unknown) => unknown) => fn(db),
  };
  return { db };
});
vi.mock("@/lib/cache", () => ({ revalidateTags: h.revalidateTags }));
vi.mock("@/lib/elections/election-id", () => ({
  getElectionIdBySlug: vi.fn().mockResolvedValue("election-2027"),
}));

import {
  codeDepartementDeLaCommune,
  departementDeLaCommune,
} from "@/lib/territoires/rendez-vous-liens";
import { CANDIDATS_SITES, isCandidatSiteUrl } from "@/config/candidats-sites";
import { parseEvenementPayload, phraseEvenement } from "@/lib/territoires/evenements";
import {
  creerBrouillonRendezVous,
  rendezVousSchema,
  traiterRendezVous,
  type RendezVousInput,
} from "@/lib/territoires/rendez-vous";

const META = { ip: "203.0.113.7", userAgent: "vitest" };
const corps = (over: Partial<RendezVousInput> = {}): RendezVousInput => ({
  candidacyId: "cmp87sei1000a27v5zadxogt2",
  commune: "le havre",
  occurredOn: "2026-12-12",
  forme: "REUNION_PUBLIQUE",
  sourceUrl: "https://www.edouardphilippe.fr/actualites/reunion",
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.candidacy.mockResolvedValue({
    candidateName: "Édouard Philippe",
    politician: { slug: "edouard-philippe" },
  });
  h.communes.mockResolvedValue([{ id: "76351", name: "Le Havre" }]);
  h.findUnique.mockResolvedValue(null);
  h.create.mockResolvedValue({ id: "ev-1" });
  h.updateMany.mockResolvedValue({ count: 1 });
});

describe("registre des sites de candidats", () => {
  it("n'admet un site que pour son candidat, en https simple", () => {
    const url = "https://www.melenchon2027.fr/agenda-de-campagne/";
    expect(isCandidatSiteUrl(url, "jean-luc-melenchon")).toBe(true);
    expect(isCandidatSiteUrl(url, "edouard-philippe")).toBe(false);
    expect(isCandidatSiteUrl(url.replace("https", "http"), "jean-luc-melenchon")).toBe(false);
    expect(isCandidatSiteUrl("https://melenchon2027.fr.exemple.org/", "jean-luc-melenchon")).toBe(
      false
    );
    expect(isCandidatSiteUrl(url, "constructor")).toBe(false);
  });

  it("ne liste que des hôtes nus", () => {
    for (const hote of Object.values(CANDIDATS_SITES).flat()) {
      expect(hote).toMatch(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/);
    }
  });

  it("n'admet un site que pour un seul candidat", () => {
    const hotes = Object.values(CANDIDATS_SITES).flat();
    expect(new Set(hotes).size).toBe(hotes.length);
  });

  it("accepte les pages relevées le 3 décembre 2026, pour leur seul candidat", () => {
    const pages: [string, string][] = [
      [
        "https://action.edouardphilippe.fr/fr/online-form/a3eba463-reunion-publique-ep-dax",
        "edouard-philippe",
      ],
      [
        "https://www.nathalie-arthaud.info/presidentielle/agenda/quimper-209902.html",
        "nathalie-arthaud",
      ],
      [
        "https://www.npa-revolutionnaires.org/articles/reunion-publique-a-lille-avec-selma-labib-et-gael-quirante",
        "selma-labib",
      ],
      ["https://glucks2027.fr/meeting/", "raphael-glucksmann"],
    ];
    for (const [url, slug] of pages) {
      expect(isCandidatSiteUrl(url, slug)).toBe(true);
      expect(isCandidatSiteUrl(url, "fabien-roussel")).toBe(false);
    }
  });
});

describe("rendezVousSchema", () => {
  it("accepte une date à venir et refuse un champ en trop", () => {
    expect(rendezVousSchema.safeParse(corps()).success).toBe(true);
    expect(rendezVousSchema.safeParse({ ...corps(), status: "PUBLISHED" }).success).toBe(false);
    expect(rendezVousSchema.safeParse(corps({ occurredOn: "2019-05-01" })).success).toBe(false);
  });
});

describe("creerBrouillonRendezVous", () => {
  it("écrit un brouillon de la commune, lié à la candidature, nom et lieu lus en base", async () => {
    expect(await creerBrouillonRendezVous(corps(), META)).toEqual({ ok: true, id: "ev-1" });
    const { data } = h.create.mock.calls[0]![0];
    expect(data).toMatchObject({
      type: "RENDEZ_VOUS_CANDIDAT",
      territoryType: "COM",
      territoryCode: "76351",
      candidacyId: corps().candidacyId,
      status: "DRAFT",
      dedupeKey: `rdv:${corps().candidacyId}:2026-12-12:76351`,
    });
    expect(parseEvenementPayload(data.type, data.payload)).toMatchObject({
      nom: "Édouard Philippe",
      lieu: "Le Havre",
      confirme: false,
    });
    expect(h.audit).toHaveBeenCalledOnce();
    expect(h.lock.mock.invocationCallOrder[0]).toBeLessThan(
      h.findUnique.mock.invocationCallOrder[0]!
    );
  });

  it("refuse le site d'une autre campagne", async () => {
    const r = await creerBrouillonRendezVous(
      corps({ sourceUrl: "https://melenchon2027.fr/agenda-de-campagne/" }),
      META
    );
    expect(r).toMatchObject({ ok: false, httpStatus: 400 });
    expect(h.create).not.toHaveBeenCalled();
  });

  it("refuse une candidature inconnue, une commune inconnue et un doublon", async () => {
    h.candidacy.mockResolvedValueOnce(null);
    expect(await creerBrouillonRendezVous(corps(), META)).toMatchObject({ httpStatus: 400 });
    h.communes.mockResolvedValueOnce([]);
    expect(await creerBrouillonRendezVous(corps(), META)).toMatchObject({ httpStatus: 400 });
    h.findUnique.mockResolvedValueOnce({ id: "ev-0" });
    expect(await creerBrouillonRendezVous(corps(), META)).toMatchObject({ httpStatus: 409 });
    expect(h.create).not.toHaveBeenCalled();
  });

  it("demande le code INSEE quand plusieurs communes portent le nom", async () => {
    h.communes.mockResolvedValueOnce([
      { id: "93066", name: "Saint-Denis" },
      { id: "97411", name: "Saint-Denis" },
    ]);
    const r = await creerBrouillonRendezVous(corps({ commune: "Saint-Denis" }), META);
    expect(r).toMatchObject({ ok: false, httpStatus: 400 });
    expect(r.ok ? "" : r.message).toContain("97411, La Réunion");
    expect(h.create).not.toHaveBeenCalled();
  });

  it("cherche par code quand un code INSEE est saisi", async () => {
    await creerBrouillonRendezVous(corps({ commune: "2a004" }), META);
    expect(h.communes.mock.calls[0]![0].where).toEqual({ id: "2A004" });
  });
});

describe("departementDeLaCommune", () => {
  it("lit deux caractères, trois outre-mer", () => {
    expect(departementDeLaCommune("76351")).toBe("Seine-Maritime");
    expect(departementDeLaCommune("2A004")).toBe("Corse-du-Sud");
    expect(departementDeLaCommune("97411")).toBe("La Réunion");
    expect(["76351", "2A004", "97120"].map(codeDepartementDeLaCommune)).toEqual([
      "76",
      "2A",
      "971",
    ]);
  });
});

describe("traiterRendezVous", () => {
  const brouillon = (over = {}) => ({
    status: "DRAFT",
    type: "RENDEZ_VOUS_CANDIDAT",
    payload: { nom: "Édouard Philippe", forme: "MEETING", lieu: "Le Havre", confirme: false },
    territoryCode: "76351",
    candidacyId: "cand-1",
    occurredOn: new Date("2026-11-28T00:00:00Z"),
    ...over,
  });

  it("publie un brouillon et ne purge que ses trois tags", async () => {
    h.findFirst.mockResolvedValue(brouillon());
    const r = await traiterRendezVous(
      "ev-1",
      { action: "PUBLIER", reviewedBy: "Relectrice" },
      META
    );
    expect(r).toEqual({ ok: true, id: "ev-1" });
    expect(h.updateMany.mock.calls[0]![0]).toEqual({
      where: { id: "ev-1", status: "DRAFT" },
      data: { status: "PUBLISHED" },
    });
    expect(h.audit.mock.calls[0]![0].data.changes).toMatchObject({ reviewedBy: "Relectrice" });
    expect(h.revalidateTags).toHaveBeenCalledExactlyOnceWith([
      "rendez-vous:cand-1",
      "territoire:76351",
      "flux-rendez-vous:76",
    ]);
  });

  it("rejette sans rien purger", async () => {
    h.findFirst.mockResolvedValue(brouillon());
    await traiterRendezVous("ev-1", { action: "REJETER", motif: "DATE_ERRONEE" }, META);
    expect(h.updateMany.mock.calls[0]![0].data).toEqual({ status: "REJECTED" });
    expect(h.revalidateTags).not.toHaveBeenCalled();
  });

  it("refuse un contenu illisible, un rendez-vous déjà traité et une course", async () => {
    const publier = { action: "PUBLIER", reviewedBy: "Relectrice" } as const;
    h.findFirst.mockResolvedValueOnce(brouillon({ payload: { nom: "x" } }));
    expect(await traiterRendezVous("ev-1", publier, META)).toMatchObject({ httpStatus: 409 });
    h.findFirst.mockResolvedValueOnce(brouillon({ status: "REJECTED" }));
    expect(await traiterRendezVous("ev-1", publier, META)).toMatchObject({ httpStatus: 409 });
    h.findFirst.mockResolvedValueOnce(null);
    expect(await traiterRendezVous("ev-1", publier, META)).toMatchObject({ httpStatus: 404 });
    expect(h.updateMany).not.toHaveBeenCalled();

    h.findFirst.mockResolvedValueOnce(brouillon());
    h.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await traiterRendezVous("ev-1", publier, META)).toMatchObject({ httpStatus: 409 });
    expect(h.revalidateTags).not.toHaveBeenCalled();
  });

  describe("confirmation par la presse", () => {
    const confirmer = (presseUrl = "https://www.lemonde.fr/politique/article/2026/11/29/x.html") =>
      traiterRendezVous("ev-1", { action: "CONFIRMER", presseUrl, reviewedBy: "Relectrice" }, META);

    it("fait passer un rendez-vous publié et passé à « tenu », avec l'article", async () => {
      h.findFirst.mockResolvedValue(brouillon({ status: "PUBLISHED" }));
      expect(await confirmer()).toEqual({ ok: true, id: "ev-1" });
      const { where, data } = h.updateMany.mock.calls[0]![0];
      expect(where).toEqual({ id: "ev-1", status: "PUBLISHED" });
      const evenement = parseEvenementPayload("RENDEZ_VOUS_CANDIDAT", data.payload)!;
      expect(evenement).toMatchObject({ confirme: true, lieu: "Le Havre" });
      expect(phraseEvenement(evenement)).toBe("Édouard Philippe : meeting tenu (Le Havre).");
      expect(h.revalidateTags).toHaveBeenCalledExactlyOnceWith([
        "rendez-vous:cand-1",
        "territoire:76351",
        "flux-rendez-vous:76",
      ]);
    });

    it("refuse un brouillon, une date à venir, un déjà confirmé et un site hors registre", async () => {
      h.findFirst.mockResolvedValueOnce(brouillon());
      expect(await confirmer()).toMatchObject({ httpStatus: 409 });
      h.findFirst.mockResolvedValueOnce(
        brouillon({ status: "PUBLISHED", occurredOn: new Date(Date.now() + 86_400_000) })
      );
      expect(await confirmer()).toMatchObject({ httpStatus: 400 });
      const payload = { ...brouillon().payload, confirme: true };
      h.findFirst.mockResolvedValueOnce(brouillon({ status: "PUBLISHED", payload }));
      expect(await confirmer()).toMatchObject({ httpStatus: 409 });
      h.findFirst.mockResolvedValueOnce(brouillon({ status: "PUBLISHED" }));
      expect(await confirmer("https://www.edouardphilippe.fr/actualites/x")).toMatchObject({
        httpStatus: 400,
      });
      expect(h.updateMany).not.toHaveBeenCalled();
    });
  });
});
