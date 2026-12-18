import { describe, expect, it } from "vitest";
import data from "@/data/budget/snapshot.json";
import { ministryRanking, officialRanking } from "../rankings";

describe("classements budgétaires", () => {
  it("compte les programmes partagés une seule fois hors classement", () => {
    const programme = data.years[0]!.programmes[0]!;
    const sample = [["A"], [], ["A", "B"], ["B"]].map((ministries, i) => ({
      ...programme,
      ministries,
      spent: 100 + i,
    }));
    expect(ministryRanking(sample)).toEqual({
      rows: [
        ["B", 103],
        ["A", 100],
      ],
      unassigned: 203,
    });
  });
  it("sépare déplacements, montants et notes renseignées en conservant les centimes", () => {
    const row = data.expenses[0]!.rows[0]!;
    const rows = [
      { ...row, official: "Élue A", amount: 110.01, noteAmount: null },
      { ...row, official: "Élu B", amount: 20.1, noteAmount: 0 },
      { ...row, official: "ÉLU B", amount: 0.02, noteAmount: 0.02 },
      { ...row, official: null, amount: 900, noteAmount: 300 },
    ];
    expect(officialRanking(rows, "amount").map((p) => p.name)).toEqual(["ÉLUE A", "ÉLU B"]);
    expect(officialRanking(rows, "notes")[0]).toEqual({
      name: "ÉLU B",
      count: 2,
      notes: 2,
      amount: 2012,
    });
  });
});
