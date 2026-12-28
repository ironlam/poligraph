import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));

import { matchListCandidacies, planNuanceWrites, planSeatWrites } from "../list-seats";
import type { CommuneResult2026, ListResult2026 } from "../parse-wide-results-2026";

function list(
  listName: string,
  seatsCM: number | null,
  listShortName = "",
  [firstName, lastName] = ["", ""],
  nuanceCode = ""
): ListResult2026 {
  return { listName, listShortName, seatsCM, firstName, lastName, nuanceCode } as ListResult2026;
}

function commune(inseeCode: string, lists: ListResult2026[]): CommuneResult2026 {
  return { inseeCode, lists } as CommuneResult2026;
}

const head = (id: string, communeId: string, listName: string | null, candidateName = "") => ({
  id,
  communeId,
  listName,
  candidateName,
});

describe("matchListCandidacies", () => {
  const candidacies = [
    { id: "a", listName: "Rennes à Gauche" },
    { id: "b", listName: "RENNES POUR TOUS" },
    { id: "c", listName: null },
  ];

  it("rapproche sur le nom normalisé, sans accents ni casse", () => {
    expect(matchListCandidacies(candidacies, list("RENNES A GAUCHE", 1))).toEqual({
      ids: ["a"],
      partial: false,
    });
  });

  it("se rabat sur le libellé abrégé", () => {
    expect(matchListCandidacies(candidacies, list("Autre nom", 1, "Rennes pour tous")).ids).toEqual(
      ["b"]
    );
  });

  it("signale un rapprochement par mots-clés", () => {
    expect(matchListCandidacies(candidacies, list("Rennes Gauche unie", 1))).toEqual({
      ids: [],
      partial: false,
    });
    expect(matchListCandidacies(candidacies, list("Gauche Rennes", 1))).toEqual({
      ids: ["a"],
      partial: true,
    });
  });
});

describe("planSeatWrites", () => {
  const heads = [
    head("h1", "35238", "Liste A"),
    head("h2", "35238", "Liste B"),
    head("h3", "01160", "Liste A"),
  ];

  it("écrit une ligne par liste, sur la tête de liste de la bonne commune", () => {
    const plan = planSeatWrites(
      [commune("35238", [list("Liste A", 44), list("Liste B", 0)])],
      heads
    );
    expect(plan.rows).toEqual([
      { id: "h1", seats: 44 },
      { id: "h2", seats: 0 },
    ]);
    expect(plan).toMatchObject({ communes: 1, lists: 2, seats: 44, skipped: [], clear: [] });
  });

  it("n'écrit rien pour une liste sans sièges publiés ni pour une commune absente de la base", () => {
    const plan = planSeatWrites(
      [commune("35238", [list("Liste A", null)]), commune("99999", [list("Liste A", 3)])],
      heads
    );
    expect(plan.rows).toEqual([]);
    expect(plan.communes).toBe(0);
  });

  it("ne garde aucun siège d'une commune dont une liste n'a pas de tête de liste", () => {
    const plan = planSeatWrites(
      [
        commune("35238", [list("Liste A", 10), list("Union", 5)]),
        commune("01160", [list("Liste A", 3)]),
      ],
      heads
    );
    expect(plan.rows).toEqual([{ id: "h3", seats: 3 }]);
    expect(plan.clear).toEqual(["h1", "h2"]);
    expect(plan.skipped).toEqual(['no match: "Union" in 35238']);
    expect(plan).toMatchObject({ communes: 2, incompleteCommunes: 1 });
  });

  it("tient pour incomplète une commune où deux listes visent la même tête", () => {
    const plan = planSeatWrites(
      [commune("35238", [list("Liste A", 10), list("LISTE A", 7)])],
      heads
    );
    expect(plan.rows).toEqual([]);
    expect(plan.skipped).toEqual(['head already taken: "LISTE A" in 35238']);
  });

  // Second round: a merged list carries a new name sharing its words with a first-round list.
  it("refuse un rapprochement par mots-clés, qui poserait les sièges sur une autre liste", () => {
    const plan = planSeatWrites(
      [
        commune("35238", [
          list("Ensemble pour notre ville demain", 30),
          list("Ensemble pour notre ville", 5),
        ]),
      ],
      [head("h1", "35238", "ENSEMBLE POUR NOTRE VILLE")]
    );
    expect(plan.rows).toEqual([]);
    expect(plan.clear).toEqual(["h1"]);
    expect(plan.skipped).toEqual(['no match: "Ensemble pour notre ville demain" in 35238']);
  });

  it("tient pour incomplète une commune dont une liste rapproche plusieurs têtes", () => {
    const plan = planSeatWrites(
      [commune("75056", [list("Paris", 9)])],
      [head("p1", "75056", "Paris"), head("p2", "75056", "PARIS")]
    );
    expect(plan.rows).toEqual([]);
    expect(plan.clear).toEqual(["p1", "p2"]);
    expect(plan.skipped).toEqual(['2 heads match: "Paris" in 75056']);
  });

  // Rodez, second round of 2026: the winning list changed its name between the rounds.
  describe("liste fusionnée entre les deux tours", () => {
    const rodez = [
      head("m", "12202", "RODEZ POUR LA VIE AVEC STEPHANE MAZARS", "Stéphane MAZARS"),
      head("o", "12202", "Autre liste", "Anne MARTIN"),
    ];
    const autre = list("Autre liste", 9);

    it("rattache les sièges à la tête de liste qui conduit la liste fusionnée", () => {
      const fusion = list("RODEZ POUR LA VIE, EN PARTAGE !", 26, "", ["Stephane", "Mazars"]);
      const plan = planSeatWrites([commune("12202", [fusion, autre])], rodez);
      expect(plan.rows).toEqual([
        { id: "m", seats: 26 },
        { id: "o", seats: 9 },
      ]);
      expect(plan.clear).toEqual([]);
    });

    it("ne rattache rien sur un nom approchant ou porté par deux têtes de liste", () => {
      const approchant = list("Nouvelle liste", 26, "", ["Stéphanie", "Mazars"]);
      expect(planSeatWrites([commune("12202", [approchant, autre])], rodez).rows).toEqual([]);

      const homonymes = [...rodez, head("m2", "12202", "Encore une liste", "MAZARS Stéphane")];
      const fusion = list("Nouvelle liste", 26, "", ["Stéphane", "Mazars"]);
      expect(planSeatWrites([commune("12202", [fusion, autre])], homonymes).rows).toEqual([]);
    });

    it("refuse une tête de liste déjà prise par une autre liste du fichier", () => {
      const fusion = list("Nouvelle liste", 26, "", ["Anne", "Martin"]);
      const plan = planSeatWrites([commune("12202", [autre, fusion])], rodez);
      expect(plan.rows).toEqual([]);
      expect(plan.skipped).toEqual(['head already taken: "Nouvelle liste" in 12202']);
    });
  });
});

describe("planNuanceWrites", () => {
  const n = (
    listName: string,
    nuanceCode: string,
    seats: number | null = null,
    leader = ["", ""]
  ) => list(listName, seats, "", leader as [string, string], nuanceCode);
  const heads = [
    head("h1", "35238", "Liste A", "Anne MARTIN"),
    head("h2", "35238", "Liste B"),
    head("h3", "01160", "Liste A"),
  ];

  it("garde le code officiel du fichier, sans le traduire en sigle de parti, sièges publiés ou non", () => {
    expect(
      planNuanceWrites(
        [
          commune("35238", [n("Liste A", "LUG", 30), n("Liste B", " LEXG ")]),
          commune("01160", [n("Liste A", "")]),
        ],
        heads
      )
    ).toEqual([
      { id: "h1", nuanceCode: "LUG" },
      { id: "h2", nuanceCode: "LEXG" },
      { id: "h3", nuanceCode: null },
    ]);
  });

  it("ne pose pas la nuance d'une liste renommée, retrouvée par sa seule tête de liste", () => {
    expect(
      planNuanceWrites(
        [commune("35238", [n("Union nouvelle", "LUG", 30, ["Anne", "Martin"])])],
        heads
      )
    ).toEqual([]);
  });

  it("ne donne aucune nuance à une tête visée par deux listes, quel que soit leur ordre", () => {
    const a = list("Autre", null, "Liste B", ["", ""], "LDVD");
    const b = n("Liste B", "LDVG");
    expect(planNuanceWrites([commune("35238", [a, b])], heads)).toEqual([]);
    expect(planNuanceWrites([commune("35238", [b, a])], heads)).toEqual([]);
  });
});
