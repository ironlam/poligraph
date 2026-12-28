import { describe, expect, it } from "vitest";
import {
  delegationSpecialeDedupeKey,
  delegationSpecialeSchema,
  electionAnnuleeDedupeKey,
  isBeforeDelegation,
  planDelegationSpeciale,
  electionAnnuleeSchema,
  parseIsoDay,
  planMaireReplacement,
  remplacerMaireSchema,
} from "../mairie-correction";

const DEC = new Date("2026-12-12T00:00:00Z");
const MARS = new Date("2026-03-22T00:00:00Z");

describe("parseIsoDay", () => {
  it("refuse un jour impossible", () => {
    expect(parseIsoDay("2026-12-12")?.toISOString()).toBe("2026-12-12T00:00:00.000Z");
    expect(parseIsoDay("2026-02-30")).toBeNull();
    expect(parseIsoDay("12/12/2026")).toBeNull();
  });
});

describe("planMaireReplacement", () => {
  it("clôt tous les maires en place à la date du nouveau", () => {
    expect(
      planMaireReplacement(
        [
          { mandateId: "a", politicianId: "p1", startDate: MARS },
          { mandateId: "b", politicianId: "p2", startDate: MARS },
        ],
        "p3",
        DEC
      )
    ).toEqual({ kind: "replace", close: ["a", "b"], keep: null });
  });

  it("enregistre un maire là où personne n'est en place", () => {
    expect(planMaireReplacement([], "p3", DEC)).toEqual({ kind: "replace", close: [], keep: null });
  });

  it("refuse un second clic", () => {
    expect(
      planMaireReplacement([{ mandateId: "a", politicianId: "p3", startDate: DEC }], "p3", DEC)
    ).toEqual({ kind: "duplicate", mandateId: "a" });
  });

  it("refuse de clore un mandat avant son début", () => {
    expect(
      planMaireReplacement([{ mandateId: "a", politicianId: "p1", startDate: DEC }], "p3", MARS)
    ).toEqual({ kind: "before-current", mandateId: "a" });
  });

  it("reconduit le même maire à une partielle : nouveau mandat, l'ancien est clos", () => {
    expect(
      planMaireReplacement([{ mandateId: "a", politicianId: "p1", startDate: MARS }], "p1", DEC)
    ).toEqual({ kind: "replace", close: ["a"], keep: null });
  });

  it("garde le bon maire déjà en place et clôt seulement l'autre", () => {
    expect(
      planMaireReplacement(
        [
          { mandateId: "a", politicianId: "p1", startDate: MARS },
          { mandateId: "b", politicianId: "p3", startDate: DEC },
        ],
        "p3",
        DEC
      )
    ).toEqual({ kind: "replace", close: ["a"], keep: "b" });
  });

  it("refuse de garder un maire si l'autre mandat commence après", () => {
    expect(
      planMaireReplacement(
        [
          { mandateId: "a", politicianId: "p3", startDate: MARS },
          { mandateId: "b", politicianId: "p1", startDate: DEC },
        ],
        "p3",
        MARS
      )
    ).toEqual({ kind: "before-current", mandateId: "b" });
  });
});

describe("schémas", () => {
  const maire = {
    communeId: "62041",
    politicianSlug: "jean-dupont",
    startDate: "2026-12-12",
    sourceUrl: "https://www.example.fr/pv.pdf",
    reason: "Élection partielle du 6 décembre 2026",
  };

  it("exige une source https, un motif et un code INSEE", () => {
    expect(remplacerMaireSchema.safeParse(maire).success).toBe(true);
    expect(remplacerMaireSchema.safeParse({ ...maire, sourceUrl: "http://x.fr" }).success).toBe(
      false
    );
    expect(remplacerMaireSchema.safeParse({ ...maire, reason: "court" }).success).toBe(false);
    expect(remplacerMaireSchema.safeParse({ ...maire, communeId: "Arras" }).success).toBe(false);
    expect(remplacerMaireSchema.safeParse({ ...maire, communeId: "2a004" }).data?.communeId).toBe(
      "2A004"
    );
  });

  const annulation = {
    communeId: "62041",
    electionLabel: "Municipales 2026",
    juridiction: "Tribunal administratif de Lille",
    decisionDate: "2026-09-22",
    definitive: true,
    partielle: "2026-12-06",
    sourceUrl: "https://www.pas-de-calais.gouv.fr/communique",
    sourceLabel: "Préfecture du Pas-de-Calais",
  };

  it("accepte une annulation sourcée, refuse une partielle antérieure à la décision", () => {
    expect(electionAnnuleeSchema.safeParse(annulation).success).toBe(true);
    expect(electionAnnuleeSchema.safeParse({ ...annulation, partielle: null }).success).toBe(true);
    expect(
      electionAnnuleeSchema.safeParse({ ...annulation, partielle: "2026-09-01" }).success
    ).toBe(false);
    expect(
      electionAnnuleeSchema.safeParse({ ...annulation, electionLabel: "Législatives" }).success
    ).toBe(false);
  });

  it("donne une clé stable à une même décision", () => {
    expect(electionAnnuleeDedupeKey(annulation)).toBe(
      "manuel:election-annulee:62041:municipales-2026:2026-09-22"
    );
  });
});

describe("délégation spéciale", () => {
  const delegation = {
    communeId: "69063",
    startDate: "2026-12-10",
    president: null,
    partielle: "2027-02-07",
    sourceUrl: "https://www.rhone.gouv.fr/arrete.pdf",
    sourceLabel: "Préfecture du Rhône",
  };

  it("valide la saisie et refuse une partielle avant l'installation", () => {
    expect(delegationSpecialeSchema.safeParse(delegation).success).toBe(true);
    expect(
      delegationSpecialeSchema.safeParse({ ...delegation, partielle: "2026-11-01" }).success
    ).toBe(false);
    expect(
      delegationSpecialeSchema.safeParse({ ...delegation, sourceUrl: "http://x.fr" }).success
    ).toBe(false);
  });

  it("donne une clé stable pour le même arrêté", () => {
    expect(delegationSpecialeDedupeKey(delegation)).toBe(
      "manuel:delegation-speciale:69063:2026-12-10"
    );
  });

  it("clôt les maires en place, sauf si l'un a pris ses fonctions ce jour-là ou après", () => {
    expect(
      planDelegationSpeciale([{ mandateId: "a", politicianId: "p1", startDate: MARS }], DEC)
    ).toEqual({ kind: "close", close: ["a"] });
    expect(planDelegationSpeciale([], DEC)).toEqual({ kind: "close", close: [] });
    expect(
      planDelegationSpeciale([{ mandateId: "a", politicianId: "p1", startDate: DEC }], DEC)
    ).toEqual({ kind: "before-current", mandateId: "a" });
  });

  it("écarte une ligne du registre antérieure à la délégation, pas celle de la partielle", () => {
    expect(isBeforeDelegation(null, MARS)).toBe(false);
    expect(isBeforeDelegation(DEC, MARS)).toBe(true);
    expect(isBeforeDelegation(DEC, null)).toBe(true);
    expect(isBeforeDelegation(MARS, DEC)).toBe(false);
    expect(isBeforeDelegation(DEC, DEC)).toBe(false);
  });
});
