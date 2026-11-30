import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  flag: vi.fn(),
  findUnique: vi.fn(),
  count: vi.fn(),
  create: vi.fn(),
  audit: vi.fn(),
  lock: vi.fn(),
  ordre: [] as string[],
}));

vi.mock("@/lib/db", () => {
  const db = {
    featureFlag: { findUnique: h.flag },
    territoireEvenement: { findUnique: h.findUnique, count: h.count, create: h.create },
    auditLog: { create: h.audit },
    $executeRaw: h.lock,
    $transaction: (fn: (tx: unknown) => unknown) => fn(db),
  };
  return { db };
});

import { DEPARTMENTS } from "@/config/departments";
import { REGIONS } from "@/config/regions";
import { isVeilleSourceUrl, VEILLE_HOTES_TERRITOIRE } from "@/config/veille-sources";
import { parseEvenementPayload, phraseEvenement } from "@/lib/territoires/evenements";
import {
  creerBrouillonVeille,
  VEILLE_FLAG,
  VEILLE_PLAFOND_JOUR,
  veilleBrouillonSchema,
  veilleDedupeKey,
  type VeilleBrouillon,
} from "@/lib/territoires/veille";

const META = { ip: "203.0.113.7", userAgent: "routine-veille" };
const corps = (over: Partial<VeilleBrouillon> = {}): VeilleBrouillon => ({
  territoryType: "DEP",
  territoryCode: "29",
  occurredOn: "2026-11-20",
  sourceUrl: "https://www.ccomptes.fr/fr/publications/x",
  sourceLabel: "Chambre régionale des comptes Bretagne",
  evenement: { type: "BUDGET_ADOPTE", exercice: 2027 },
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.flag.mockResolvedValue({ enabled: true });
  h.findUnique.mockResolvedValue(null);
  h.count.mockResolvedValue(0);
  h.create.mockResolvedValue({ id: "ev-1" });
  h.ordre.length = 0;
  h.lock.mockImplementation(async () => void h.ordre.push("verrou"));
});

describe("veilleBrouillonSchema", () => {
  it("accepte un corps complet", () => {
    expect(veilleBrouillonSchema.safeParse(corps()).success).toBe(true);
  });

  it("refuse tout champ inconnu, à la racine comme dans l'événement", () => {
    expect(veilleBrouillonSchema.safeParse({ ...corps(), status: "PUBLISHED" }).success).toBe(
      false
    );
    expect(
      veilleBrouillonSchema.safeParse(
        corps({ evenement: { type: "SEANCE_CONSEIL", phrase: "libre" } as never })
      ).success
    ).toBe(false);
  });

  it("refuse un type hors liste, une commune, une date future ou mal formée", () => {
    const refuse = (over: object) =>
      expect(veilleBrouillonSchema.safeParse({ ...corps(), ...over }).success).toBe(false);
    refuse({ evenement: { type: "CHANGEMENT_PRESIDENT", nom: "A B", predecesseur: null } });
    refuse({ territoryType: "COM", territoryCode: "29019" });
    refuse({ occurredOn: "2999-01-01" });
    refuse({ occurredOn: "20/11/2026" });
  });
});

describe("isVeilleSourceUrl", () => {
  const registre = { "DEP:29": ["finistere.fr"] };

  it("admet les hôtes communs, sous-domaines compris, et la presse des affaires", () => {
    expect(isVeilleSourceUrl("https://www.ccomptes.fr/fr/x", "DEP", "29")).toBe(true);
    expect(isVeilleSourceUrl("https://www.lemonde.fr/politique/x", "REG", "53")).toBe(true);
  });

  it("n'admet le site d'une collectivité que pour son territoire", () => {
    expect(isVeilleSourceUrl("https://www.finistere.fr/seance", "DEP", "29", registre)).toBe(true);
    expect(isVeilleSourceUrl("https://www.finistere.fr/seance", "DEP", "55", registre)).toBe(false);
    expect(isVeilleSourceUrl("https://www.finistere.fr/seance", "REG", "29", registre)).toBe(false);
  });

  it("refuse http, un port, des identifiants, un hôte qui imite et un blog", () => {
    for (const url of [
      "http://www.ccomptes.fr/x",
      "https://www.ccomptes.fr:8443/x",
      "https://ccomptes.fr@exemple.org/x",
      "https://ccomptes.fr.exemple.org/x",
      "https://fauxccomptes.fr/x",
      "https://blog.exemple.org/x",
      "pas une adresse",
    ]) {
      expect(isVeilleSourceUrl(url, "DEP", "29", registre), url).toBe(false);
    }
  });
});

describe("VEILLE_HOTES_TERRITOIRE", () => {
  const entrees = Object.entries(VEILLE_HOTES_TERRITOIRE);

  it("ne nomme que des territoires qui existent, chacun avec ses hôtes nus", () => {
    expect(entrees.length).toBeGreaterThan(0);
    for (const [cle, hotes] of entrees) {
      const [type, code = ""] = cle.split(":");
      const existe = type === "DEP" ? code in DEPARTMENTS : REGIONS.some((r) => r.code === code);
      expect(type === "DEP" || type === "REG", cle).toBe(true);
      expect(existe, cle).toBe(true);
      expect(hotes.length, cle).toBeGreaterThan(0);
      for (const hote of hotes) expect(hote, cle).toMatch(/^(?!www\.)[a-z0-9-]+(\.[a-z0-9-]+)+$/);
    }
  });

  it("ne prête le site d'une collectivité à aucune autre", () => {
    const tous = entrees.flatMap(([, hotes]) => hotes);
    expect(new Set(tous).size).toBe(tous.length);
    for (const [cle, hotes] of entrees) {
      const [type, code] = cle.split(":") as ["DEP" | "REG", string];
      for (const [autre] of entrees) {
        const [t, c] = autre.split(":") as ["DEP" | "REG", string];
        expect(isVeilleSourceUrl(`https://www.${hotes[0]}/seances`, t, c), `${cle} ${autre}`).toBe(
          t === type && c === code
        );
      }
    }
  });
});

describe("creerBrouillonVeille", () => {
  it("crée un brouillon, toujours DRAFT, avec le conseil du territoire", async () => {
    expect(await creerBrouillonVeille(corps(), META)).toEqual({ statut: "CREE", id: "ev-1" });
    const data = h.create.mock.calls[0]?.[0].data;
    expect(data).toMatchObject({
      type: "BUDGET_ADOPTE",
      territoryType: "DEP",
      territoryCode: "29",
      status: "DRAFT",
      payload: { exercice: 2027, conseil: "DEPARTEMENTAL" },
      dedupeKey: veilleDedupeKey(corps()),
    });
    expect(data.occurredOn.toISOString()).toBe("2026-11-20T00:00:00.000Z");
    const evenement = parseEvenementPayload(data.type, data.payload)!;
    expect(phraseEvenement(evenement)).toBe(
      "Le conseil départemental a adopté son budget primitif 2027."
    );
  });

  it("trace la création dans auditLog", async () => {
    await creerBrouillonVeille(corps(), META);
    expect(h.audit).toHaveBeenCalledExactlyOnceWith({
      data: {
        action: "CREATE",
        entityType: "TerritoireEvenement",
        entityId: "ev-1",
        changes: {
          origine: "veille",
          type: "BUDGET_ADOPTE",
          territoryType: "DEP",
          territoryCode: "29",
          status: "DRAFT",
          sourceUrl: corps().sourceUrl,
        },
        userId: "veille",
        ipAddress: META.ip,
        userAgent: META.userAgent,
      },
    });
  });

  it("lit le drapeau de coupure à chaque appel et n'écrit rien s'il est absent ou éteint", async () => {
    h.flag.mockResolvedValueOnce(null).mockResolvedValueOnce({ enabled: false });
    expect(await creerBrouillonVeille(corps(), META)).toEqual({ statut: "COUPEE" });
    expect(await creerBrouillonVeille(corps(), META)).toEqual({ statut: "COUPEE" });
    await creerBrouillonVeille(corps(), META);
    expect(h.flag).toHaveBeenCalledTimes(3);
    expect(h.flag.mock.calls[0]?.[0].where).toEqual({ name: VEILLE_FLAG });
    expect(h.create).toHaveBeenCalledTimes(1);
  });

  it("refuse un territoire inconnu et un hôte hors registre, sans écrire", async () => {
    expect(await creerBrouillonVeille(corps({ territoryCode: "00" }), META)).toEqual({
      statut: "TERRITOIRE_INCONNU",
    });
    expect(
      await creerBrouillonVeille(corps({ sourceUrl: "https://blog.exemple.org/x" }), META)
    ).toEqual({ statut: "SOURCE_REFUSEE" });
    expect(h.create).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("est idempotente sur territoire, type et adresse de la source", async () => {
    h.findUnique.mockResolvedValueOnce({ id: "ev-0" });
    expect(await creerBrouillonVeille(corps(), META)).toEqual({ statut: "DEJA_CONNU", id: "ev-0" });
    expect(h.create).not.toHaveBeenCalled();

    const cle = veilleDedupeKey(corps());
    expect(veilleDedupeKey(corps({ sourceUrl: `${corps().sourceUrl}#haut` }))).toBe(cle);
    expect(veilleDedupeKey(corps({ occurredOn: "2026-11-19", sourceLabel: "Autre" }))).toBe(cle);
    expect(veilleDedupeKey(corps({ territoryCode: "55" }))).not.toBe(cle);
    expect(veilleDedupeKey(corps({ evenement: { type: "SEANCE_CONSEIL" } }))).not.toBe(cle);
    expect(veilleDedupeKey(corps({ sourceUrl: "https://www.ccomptes.fr/y" }))).not.toBe(cle);
  });

  it("plafonne les brouillons du jour pour le territoire visé", async () => {
    h.count.mockResolvedValueOnce(VEILLE_PLAFOND_JOUR - 1);
    expect((await creerBrouillonVeille(corps(), META)).statut).toBe("CREE");
    h.count.mockResolvedValueOnce(VEILLE_PLAFOND_JOUR);
    expect(await creerBrouillonVeille(corps(), META)).toEqual({ statut: "PLAFOND" });
    expect(h.create).toHaveBeenCalledTimes(1);

    const where = h.count.mock.calls[0]?.[0].where;
    expect(where).toMatchObject({ territoryType: "DEP", territoryCode: "29" });
    expect(where.dedupeKey).toEqual({ startsWith: "veille:DEP:29:" });
    expect(where.createdAt.gte.toISOString()).toMatch(/T00:00:00\.000Z$/);
  });

  it("prend le verrou du territoire avant de lire l'existant et le plafond", async () => {
    h.findUnique.mockImplementation(async () => (h.ordre.push("connu"), null));
    h.count.mockImplementation(async () => (h.ordre.push("plafond"), 0));
    h.create.mockImplementation(async () => (h.ordre.push("création"), { id: "ev-1" }));
    await creerBrouillonVeille(corps(), META);
    expect(h.ordre).toEqual(["verrou", "connu", "plafond", "création"]);
    // Tagged template: the key is a bound parameter, the territory's prefix and nothing else.
    expect(h.lock.mock.calls[0]?.slice(1)).toEqual(["veille:DEP:29:"]);

    h.lock.mockClear();
    await creerBrouillonVeille(corps({ territoryCode: "55" }), META);
    expect(h.lock.mock.calls[0]?.slice(1)).toEqual(["veille:DEP:55:"]);
  });

  it("laisse une personne saisir sans drapeau ni plafond, avec le même registre et la même clé", async () => {
    h.flag.mockResolvedValue(null);
    h.count.mockResolvedValue(VEILLE_PLAFOND_JOUR);
    expect(await creerBrouillonVeille(corps(), META, "saisie")).toEqual({
      statut: "CREE",
      id: "ev-1",
    });
    expect(h.flag).not.toHaveBeenCalled();
    expect(h.count).not.toHaveBeenCalled();
    expect(h.create.mock.calls[0]?.[0].data).toMatchObject({
      status: "DRAFT",
      dedupeKey: veilleDedupeKey(corps()),
    });
    const audit = h.audit.mock.calls[0]?.[0].data;
    expect(audit.changes).toMatchObject({ origine: "saisie", status: "DRAFT" });
    expect(audit).not.toHaveProperty("userId");

    expect(
      await creerBrouillonVeille(corps({ sourceUrl: "https://blog.exemple.org/x" }), META, "saisie")
    ).toEqual({ statut: "SOURCE_REFUSEE" });
    h.findUnique.mockResolvedValueOnce({ id: "ev-0" });
    expect(await creerBrouillonVeille(corps(), META, "saisie")).toEqual({
      statut: "DEJA_CONNU",
      id: "ev-0",
    });
    expect(h.create).toHaveBeenCalledTimes(1);
  });
});
