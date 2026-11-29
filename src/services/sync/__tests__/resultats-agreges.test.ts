import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));

import type { IdentiteCandidat } from "@/services/sync/resultats-agreges-plan";
import { apparier, rattacherEuropeennes } from "@/services/sync/resultats-agreges";

// Panel 5 of the 2024 European election, as the dataset gives it in two departments.
const liste = (codeDepartement: string, noPanneau = 5): IdentiteCandidat => ({
  cle: `${codeDepartement}|${noPanneau}||||`,
  codeDepartement,
  noPanneau,
  nom: null,
  prenom: null,
  liste: null,
  libelleAbregeListe: "La FRANCE REVIENT",
  libelleEtenduListe: "LA FRANCE REVIENT ! AVEC JORDAN BARDELLA ET MARINE LE PEN",
  nomTeteListe: null,
  binome: null,
  nuance: "LRN",
});

describe("rattacherEuropeennes", () => {
  it("rattache une liste au nom étendu, avec la nuance du ministère, sans circonscription", () => {
    expect(rattacherEuropeennes(liste("29"))).toEqual({
      cle: "liste:5",
      candidateName: "LA FRANCE REVIENT ! AVEC JORDAN BARDELLA ET MARINE LE PEN",
      listName: "LA FRANCE REVIENT ! AVEC JORDAN BARDELLA ET MARINE LE PEN",
      partyLabel: "LRN",
      constituencyCode: null,
      constituencyName: null,
    });
  });
});

describe("apparier", () => {
  it("crée une seule candidature pour une liste présente dans tous les départements", () => {
    const a = apparier([liste("29"), liste("01"), liste("29", 6)], rattacherEuropeennes, []);
    expect(a.aCreer.map((c) => c.cle)).toEqual(["liste:5", "liste:6"]);
    expect(a.cibleParCandidat.get(liste("01").cle)).toBe("liste:5");
  });

  it("retrouve au second passage les candidatures créées au premier", () => {
    const existantes = [
      {
        id: "c5",
        listName: "LA FRANCE REVIENT ! AVEC JORDAN BARDELLA ET MARINE LE PEN",
        candidateName: "LA FRANCE REVIENT ! AVEC JORDAN BARDELLA ET MARINE LE PEN",
        constituencyCode: null,
      },
    ];
    const a = apparier([liste("29")], rattacherEuropeennes, existantes);
    expect(a.aCreer).toEqual([]);
    expect(a.idParCible.get("liste:5")).toBe("c5");
  });

  it("s'arrête si deux candidatures existantes portent la même clé", () => {
    const doublon = { listName: "X", candidateName: "X", constituencyCode: null };
    expect(() =>
      apparier([liste("29")], rattacherEuropeennes, [
        { id: "a", ...doublon },
        { id: "b", ...doublon },
      ])
    ).toThrow("Deux candidatures existantes");
  });
});
