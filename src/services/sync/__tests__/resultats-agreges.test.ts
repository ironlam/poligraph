import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));

import type { IdentiteCandidat } from "@/services/sync/resultats-agreges-plan";
import {
  apparier,
  rattacherEuropeennes,
  rattacherLegislatives,
  rattacherDepartementales,
  rattacherRegionales,
} from "@/services/sync/resultats-agreges";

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
  perimetre: null,
  libellePerimetre: null,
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

describe("rattacherLegislatives", () => {
  // Round 1, 1st constituency of Ain, as the ministry's file and the aggregated dataset give it.
  const circonscriptions = [
    {
      codeDepartement: "01",
      constituencyCode: "01-0101",
      constituencyName: "1ère circonscription (Ain)",
      noPanneau: 2,
      nom: "MAÎTRE",
      prenom: "Christophe",
      nuance: "RN",
    },
  ];
  const maitre: IdentiteCandidat = {
    ...liste("01", 2),
    cle: "01|2|MAÎTRE|Christophe||",
    nom: "MAÎTRE",
    prenom: "Christophe",
    libelleAbregeListe: null,
    libelleEtenduListe: null,
    nuance: "RN",
  };

  it("rattache le candidat à sa circonscription, au nom tel que la base l'écrit", () => {
    expect(rattacherLegislatives(circonscriptions)(maitre)).toEqual({
      cle: "01-0101|CHRISTOPHE MAÎTRE",
      candidateName: "Christophe MAÎTRE",
      listName: null,
      partyLabel: "RN",
      constituencyCode: "01-0101",
      constituencyName: "1ère circonscription (Ain)",
    });
  });

  it("retrouve la candidature du second tour déjà en base", () => {
    const existante = {
      id: "c-maitre",
      listName: null,
      candidateName: "Christophe MAÎTRE",
      constituencyCode: "01-0101",
    };
    const a = apparier([maitre], rattacherLegislatives(circonscriptions), [existante]);
    expect(a.aCreer).toEqual([]);
    expect(a.idParCible.get("01-0101|CHRISTOPHE MAÎTRE")).toBe("c-maitre");
  });

  it("s'arrête sur un candidat absent du fichier par circonscription", () => {
    expect(() => rattacherLegislatives(circonscriptions)({ ...maitre, noPanneau: 3 })).toThrow(
      "Candidat absent du fichier par circonscription"
    );
  });
});

describe("rattacherRegionales", () => {
  // Round 2 in Ain, as the dataset gives it: no list name, only the head of the list.
  const tete = (codeDepartement: string): IdentiteCandidat => ({
    ...liste(codeDepartement, 2),
    cle: `${codeDepartement}|2|GREBERT|Fabienne||`,
    nom: "GREBERT",
    prenom: "Fabienne",
    libelleAbregeListe: null,
    libelleEtenduListe: null,
    nuance: "LUG",
  });

  it("nomme la liste par sa tête, dans sa région, sans nom de liste inventé", () => {
    expect(rattacherRegionales(tete("01"))).toEqual({
      cle: "REG-84|FABIENNE GREBERT",
      candidateName: "Fabienne GREBERT",
      listName: null,
      partyLabel: "LUG",
      constituencyCode: "REG-84",
      constituencyName: "Auvergne-Rhône-Alpes",
    });
  });

  it("réunit les sections départementales d'une même liste", () => {
    const a = apparier([tete("01"), tete("69"), tete("63")], rattacherRegionales, []);
    expect(a.aCreer).toHaveLength(1);
  });

  it("place l'outre-mer dans sa propre région", () => {
    expect(rattacherRegionales(tete("971")).constituencyCode).toBe("REG-01");
    expect(rattacherRegionales(tete("2A")).constituencyCode).toBe("REG-94");
  });

  it("s'arrête sur un département sans région", () => {
    expect(() => rattacherRegionales(tete("ZZ"))).toThrow("Département sans région");
  });
});

describe("rattacherDepartementales", () => {
  // Round 1 in L'Abergement-Clémenciat (Ain), as the dataset gives it.
  const binome = (perimetre: string | null, libellePerimetre: string | null): IdentiteCandidat => ({
    ...liste("01", 1),
    cle: "01|1||||Mme CHMARA Patricia et M. MATHIAS Patrick|08",
    libelleAbregeListe: null,
    libelleEtenduListe: null,
    binome: "Mme CHMARA Patricia et M. MATHIAS Patrick",
    perimetre,
    libellePerimetre,
    nuance: "BC-UCD",
  });

  it("rattache le binôme à son canton, au nom tel que publié", () => {
    expect(rattacherDepartementales(binome("08", "Châtillon-sur-Chalaronne"))).toEqual({
      cle: "CAN-0108|MME CHMARA PATRICIA ET M. MATHIAS PATRICK",
      candidateName: "Mme CHMARA Patricia et M. MATHIAS Patrick",
      listName: null,
      partyLabel: "BC-UCD",
      constituencyCode: "CAN-0108",
      constituencyName: "Châtillon-sur-Chalaronne",
    });
  });

  it("relie les deux graphies d'un même binôme du canton 29-20 à une seule candidature", () => {
    const tour = (nom: string): IdentiteCandidat => ({
      ...binome("20", "Plouigneau"),
      codeDepartement: "29",
      binome: nom,
    });
    const a = apparier(
      [
        tour("Mme COLLONGES Sylvie et M. RIOU Thierry"),
        tour("Mme COLLONGUES Sylvie et M. RIOU Thierry"),
      ],
      rattacherDepartementales,
      []
    );
    expect(a.aCreer.map((c) => c.candidateName)).toEqual([
      "Mme COLLONGES Sylvie et M. RIOU Thierry",
    ]);
  });

  it("s'arrête sur un binôme dont le canton n'est pas connu", () => {
    expect(() => rattacherDepartementales(binome(null, null))).toThrow("sans canton");
  });
});
