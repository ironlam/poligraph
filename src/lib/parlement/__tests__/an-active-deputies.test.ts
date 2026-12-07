import { describe, expect, it } from "vitest";
import {
  parseAnActiveDeputies,
  parseAnOrgan,
  type AnOrgan,
} from "@/lib/parlement/an-active-deputies";

// Shapes copied from the AMO10 archive of 2026-12-07, personal data replaced.

const seat = (extra: Record<string, unknown> = {}) => ({
  uid: "PM842426",
  typeOrgane: "ASSEMBLEE",
  legislature: "17",
  dateDebut: "2024-07-07",
  dateFin: null,
  election: {
    lieu: {
      departement: "Allier",
      numDepartement: "03",
      numCirco: "2",
    },
  },
  mandature: { datePriseFonction: "2024-07-08" },
  organes: { organeRef: "PO838901" },
  ...extra,
});

const group = (organeRef: string, codeQualite = "Membre", dateDebut = "2024-07-19") => ({
  uid: `PM-${organeRef}-${codeQualite}`,
  typeOrgane: "GP",
  dateDebut,
  dateFin: null,
  infosQualite: { codeQualite },
  organes: { organeRef },
});

function acteur(mandats: unknown[], extra: Record<string, unknown> = {}) {
  return {
    acteur: {
      uid: { "#text": "PA793182" },
      etatCivil: {
        ident: { civ: "M.", prenom: "Jean", nom: "Exemple-Test" },
        infoNaissance: { dateNais: "1990-01-31", villeNais: "Montluçon" },
      },
      profession: { libelleCourant: "Chauffeur-livreur" },
      adresses: {
        adresse: [
          { typeLibelle: "Adresse officielle", ville: "Paris 07 SP" },
          { typeLibelle: "Mèl", valElec: "contact@example.org" },
          { typeLibelle: "Mèl", valElec: "jean.exemple@assemblee-nationale.fr" },
          { typeLibelle: "Twitter", valElec: "@jexemple" },
          { typeLibelle: "Facebook", valElec: "jean.exemple" },
        ],
      },
      mandats: { mandat: mandats },
      ...extra,
    },
  };
}

const organs = new Map<string, AnOrgan>([
  ["PO840056", { uid: "PO840056", codeType: "GP", libelle: "Non inscrit", libelleAbrev: "NI" }],
  [
    "PO845485",
    {
      uid: "PO845485",
      codeType: "GP",
      libelle: "Libertés, Indépendants, Outre-mer et Territoires",
      libelleAbrev: "LIOT",
    },
  ],
  ["PO999999", { uid: "PO999999", codeType: "GP", libelle: "Nouveau groupe", libelleAbrev: "NG" }],
]);

describe("parseAnActiveDeputies", () => {
  it("reads the current group from the group organ, not from an older export", () => {
    const { deputies, invalid } = parseAnActiveDeputies(
      [acteur([seat(), group("PO840056", "Député non-inscrit", "2026-11-30")])],
      organs
    );
    expect(invalid).toEqual([]);
    expect(deputies).toHaveLength(1);
    expect(deputies[0]).toMatchObject({
      id: "PA793182",
      legislature: "17",
      civ: "M.",
      prenom: "Jean",
      nom: "Exemple-Test",
      naissance: "1990-01-31",
      villeNaissance: "Montluçon",
      groupeAbrev: "NI",
      groupe: "Non inscrit",
      departementNom: "Allier",
      departementCode: "03",
      circo: "2",
      datePriseFonction: "2024-07-08",
      twitter: "@jexemple",
      facebook: "jean.exemple",
      website: "",
    });
  });

  it("prefers the Assemblée mailbox over a personal one", () => {
    const { deputies } = parseAnActiveDeputies([acteur([seat(), group("PO845485")])], organs);
    expect(deputies[0]?.mail).toBe("jean.exemple@assemblee-nationale.fr");
  });

  it("maps a group through the crosswalk of official organ uids", () => {
    const { deputies } = parseAnActiveDeputies([acteur([seat(), group("PO845485")])], organs);
    expect(deputies[0]?.groupeAbrev).toBe("LIOT");
  });

  it("counts a group president once, despite the two mandates in the same group", () => {
    const { deputies, invalid } = parseAnActiveDeputies(
      [acteur([group("PO845485"), group("PO845485", "Président", "2025-10-29"), seat()])],
      organs
    );
    expect(invalid).toEqual([]);
    expect(deputies[0]?.groupeAbrev).toBe("LIOT");
  });

  it("reads a group missing from the crosswalk under its official abbreviation", () => {
    const { deputies } = parseAnActiveDeputies([acteur([seat(), group("PO999999")])], organs);
    expect(deputies[0]).toMatchObject({ groupeAbrev: "NG", groupe: "Nouveau groupe" });
  });

  it("writes Corsica in upper case", () => {
    const corse = seat({
      election: { lieu: { departement: "Corse-du-Sud", numDepartement: "2a", numCirco: "1" } },
    });
    const { deputies } = parseAnActiveDeputies([acteur([corse, group("PO845485")])], organs);
    expect(deputies[0]?.departementCode).toBe("2A");
  });

  it("accepts a single mandate written as an object, not an array", () => {
    const { deputies } = parseAnActiveDeputies(
      [{ acteur: { ...acteur([]).acteur, mandats: { mandat: seat() } } }],
      organs
    );
    expect(deputies[0]).toMatchObject({ id: "PA793182", groupeAbrev: "", groupe: "" });
  });

  it("reports, never guesses, a deputy it cannot read", () => {
    const { deputies, invalid } = parseAnActiveDeputies(
      [
        acteur([group("PO845485")]),
        acteur([seat(), group("PO845485"), group("PO840056")]),
        acteur([seat(), group("PO123456")]),
        acteur([seat({ dateFin: "2026-12-01" }), group("PO845485")]),
        acteur([seat({ mandature: {} }), group("PO845485")]),
        acteur([seat({ mandature: { datePriseFonction: "2024-02-30" } }), group("PO845485")]),
        { organe: {} },
      ],
      organs
    );
    expect(deputies).toEqual([]);
    expect(invalid).toEqual([
      "PA793182 : aucun mandat de député en cours",
      "PA793182 : plusieurs groupes en cours (PO845485, PO840056)",
      "PA793182 : groupe PO123456 inconnu",
      "PA793182 : aucun mandat de député en cours",
      "PA793182 : date de prise de fonction absente",
      "PA793182 : date de prise de fonction absente",
      "fichier sans acteur",
    ]);
  });
});

describe("parseAnOrgan", () => {
  it("reads the identifiers and labels of an organ file", () => {
    expect(
      parseAnOrgan({
        organe: {
          uid: "PO845485",
          codeType: "GP",
          libelle: "Libertés, Indépendants, Outre-mer et Territoires",
          libelleAbrev: "LIOT",
        },
      })
    ).toEqual({
      uid: "PO845485",
      codeType: "GP",
      libelle: "Libertés, Indépendants, Outre-mer et Territoires",
      libelleAbrev: "LIOT",
    });
  });

  it("returns null for anything else", () => {
    expect(parseAnOrgan({ acteur: {} })).toBeNull();
    expect(parseAnOrgan({ organe: { uid: "" } })).toBeNull();
  });
});
