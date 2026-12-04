import { describe, expect, it } from "vitest";
import {
  UNRELIABLE_REASON,
  computedPositionsNote,
  officialSourceOf,
  officialGroupCountsView,
  voteCoverageView,
  type AnOrganLabel,
  type OfficialGroupCountRow,
  type OfficialGroupSnapshot,
} from "../scrutin-provenance";

const TOTALS = { votesFor: 300, votesAgainst: 200, votesAbstain: 10 };

describe("voteCoverageView", () => {
  it("says nothing is imported when there is no row, never that nobody voted", () => {
    const view = voteCoverageView({ POUR: 0, CONTRE: 0, ABSTENTION: 0, NON_VOTANT: 0 }, TOTALS);
    expect(view.status).toBe("pending");
    expect(view.summary).toContain("pas une absence de votants");
  });

  it("is partial when fewer votes are recorded than the official total", () => {
    const view = voteCoverageView(
      { POUR: 290, CONTRE: 200, ABSTENTION: 10, NON_VOTANT: 3 },
      TOTALS
    );
    expect(view.status).toBe("partial");
    expect(view.summary).toContain("500 votes individuels enregistrés sur 510");
  });

  it("never reports complete, even when every counter matches", () => {
    const view = voteCoverageView(
      { POUR: 300, CONTRE: 200, ABSTENTION: 10, NON_VOTANT: 0 },
      TOTALS
    );
    expect(view.status).not.toBe("complete");
    expect(view.label).toBe("Compteurs concordants");
    expect(view.description).toContain("ne prouve pas");
  });

  it("flags more recorded votes than the official total as a discrepancy", () => {
    const view = voteCoverageView(
      { POUR: 301, CONTRE: 200, ABSTENTION: 10, NON_VOTANT: 0 },
      TOTALS
    );
    expect(view.status).toBe("unverified");
    expect(view.label).toBe("Écart avec le total officiel");
    expect(view.summary).toContain("Pour : 301 enregistrés pour 300");
  });

  it("does not count non-voters in the comparison with the official totals", () => {
    const view = voteCoverageView(
      { POUR: 300, CONTRE: 200, ABSTENTION: 10, NON_VOTANT: 40 },
      TOTALS
    );
    expect(view.label).toBe("Compteurs concordants");
  });

  it("treats only non-voter rows as partial, not as empty", () => {
    const view = voteCoverageView({ POUR: 0, CONTRE: 0, ABSTENTION: 0, NON_VOTANT: 5 }, TOTALS);
    expect(view.status).toBe("partial");
  });
});

const ORGANES: AnOrganLabel[] = [
  {
    organeRef: "PO1",
    label: "UDR",
    abbreviation: "UDR",
    startDate: new Date("2024-09-12T00:00:00Z"),
    endDate: new Date("2025-09-04T00:00:00Z"),
  },
  {
    organeRef: "PO2",
    label: "Rassemblement National",
    abbreviation: "RN",
    startDate: new Date("2024-07-18T00:00:00Z"),
    endDate: null,
  },
];

function row(overrides: Partial<OfficialGroupCountRow> = {}): OfficialGroupCountRow {
  return {
    organeRef: "PO2",
    memberCount: 120,
    forCount: 200,
    againstCount: 100,
    abstainCount: 5,
    nonVoterCount: 3,
    majorityPosition: "POUR",
    issues: [],
    ...overrides,
  };
}

function snapshot(rows: OfficialGroupCountRow[], overrides: Partial<OfficialGroupSnapshot> = {}) {
  return { imported: true, issues: [], rows, ...overrides };
}

const SCRUTIN = {
  votingDate: new Date("2025-03-01T00:00:00Z"),
  votesFor: 300,
  votesAgainst: 150,
  votesAbstain: 8,
};

/** Two rows that add up to SCRUTIN. */
function validRows() {
  return [
    row({ organeRef: "PO2", forCount: 200, againstCount: 100, abstainCount: 5 }),
    row({
      organeRef: "PO1",
      memberCount: 40,
      forCount: 100,
      againstCount: 50,
      abstainCount: 3,
      majorityPosition: "CONTRE",
    }),
  ];
}

describe("officialGroupCountsView", () => {
  it("reports a scrutin without snapshot as not imported", () => {
    const view = officialGroupCountsView({
      snapshot: { imported: false, issues: null, rows: [] },
      organes: ORGANES,
      scrutin: SCRUTIN,
    });
    expect(view).toEqual({ kind: "not-imported" });
  });

  it("shows the counts under the labels of the official referential, largest group first", () => {
    const view = officialGroupCountsView({
      snapshot: snapshot(validRows()),
      organes: ORGANES,
      scrutin: SCRUTIN,
    });
    expect(view.kind).toBe("shown");
    if (view.kind !== "shown") return;
    expect(view.rows.map((r) => r.label)).toEqual(["Rassemblement National", "UDR"]);
    expect(view.rows[1]).toMatchObject({ forCount: 100 });
  });

  // #1582 : la source annonçait « contre » pour un groupe qui avait voté pour à 100 contre 50.
  it("derives the majority position from the counts, not from the source label", () => {
    const view = officialGroupCountsView({
      snapshot: snapshot(validRows()),
      organes: ORGANES,
      scrutin: SCRUTIN,
    });
    if (view.kind !== "shown") throw new Error("view should be shown");
    expect(view.rows.map((r) => [r.abbreviation, r.majorityPosition])).toEqual([
      ["RN", "POUR"],
      ["UDR", "POUR"],
    ]);
  });

  it("gives no majority position when two positions tie, whatever the source says", () => {
    const view = officialGroupCountsView({
      snapshot: snapshot([
        row({ organeRef: "PO2", forCount: 200, againstCount: 100, abstainCount: 5 }),
        row({
          organeRef: "PO1",
          memberCount: 40,
          forCount: 50,
          againstCount: 50,
          abstainCount: 3,
          majorityPosition: "POUR",
        }),
      ]),
      organes: ORGANES,
      scrutin: { ...SCRUTIN, votesFor: 250 },
    });
    if (view.kind !== "shown") throw new Error("view should be shown");
    expect(view.rows[1]).toMatchObject({ abbreviation: "UDR", majorityPosition: null });
  });

  it("withholds when the parser reported an issue on a row", () => {
    const rows = validRows();
    rows[0] = row({ issues: ["organeRef: doublon à l'index 3"] });
    const view = officialGroupCountsView({
      snapshot: snapshot(rows),
      organes: ORGANES,
      scrutin: SCRUTIN,
    });
    expect(view).toMatchObject({ kind: "withheld", origin: "unreliable" });
  });

  it("withholds when the snapshot itself has issues", () => {
    const view = officialGroupCountsView({
      snapshot: snapshot([], { issues: ["ventilationVotes: objet absent"] }),
      organes: ORGANES,
      scrutin: SCRUTIN,
    });
    expect(view).toMatchObject({ kind: "withheld", origin: "unreliable" });
  });

  it("never turns a missing count into zero", () => {
    const rows = validRows();
    rows[0] = row({ forCount: null });
    const view = officialGroupCountsView({
      snapshot: snapshot(rows),
      organes: ORGANES,
      scrutin: SCRUTIN,
    });
    expect(view).toMatchObject({ kind: "withheld", origin: "unreliable" });
  });

  it("names the import as the cause only while the referential is not imported", () => {
    for (const organes of [null, []]) {
      const view = officialGroupCountsView({
        snapshot: snapshot(validRows()),
        organes,
        scrutin: SCRUTIN,
      });
      expect(view).toMatchObject({ kind: "withheld", origin: "import" });
    }
  });

  it("withholds a group that the imported referential does not know (PO0)", () => {
    const rows = validRows();
    rows[1] = row({
      organeRef: "PO0",
      memberCount: 40,
      forCount: 100,
      againstCount: 50,
      abstainCount: 3,
    });
    const view = officialGroupCountsView({
      snapshot: snapshot(rows),
      organes: ORGANES,
      scrutin: SCRUTIN,
    });
    expect(view).toMatchObject({ kind: "withheld", origin: "unreliable" });
  });

  it("does not use a group label outside the period of that group", () => {
    const view = officialGroupCountsView({
      snapshot: snapshot(validRows()),
      organes: ORGANES,
      scrutin: { ...SCRUTIN, votingDate: new Date("2025-09-05T00:00:00Z") },
    });
    expect(view).toMatchObject({ kind: "withheld", origin: "unreliable" });
  });

  it("accepts a scrutin on the first and the last day of a group", () => {
    for (const day of ["2024-09-12", "2025-09-04"]) {
      const view = officialGroupCountsView({
        snapshot: snapshot([
          row({ organeRef: "PO1", forCount: 300, againstCount: 150, abstainCount: 8 }),
        ]),
        organes: ORGANES,
        scrutin: { ...SCRUTIN, votingDate: new Date(`${day}T00:00:00Z`) },
      });
      expect(view.kind).toBe("shown");
    }
  });

  it("withholds counts that do not add up to the scrutin total", () => {
    const rows = validRows();
    rows[0] = row({ organeRef: "PO2", forCount: 199, againstCount: 100, abstainCount: 5 });
    const view = officialGroupCountsView({
      snapshot: snapshot(rows),
      organes: ORGANES,
      scrutin: SCRUTIN,
    });
    expect(view).toMatchObject({ kind: "withheld", origin: "unreliable" });
  });
});

describe("officialGroupCountsView attribution", () => {
  it("never blames the official source: the cause is not established", () => {
    const unknownGroup = [row({ organeRef: "PO0" })];
    const outsidePeriod = validRows();
    const cases = [
      { rows: [row({ issues: ["x"] })], date: SCRUTIN.votingDate },
      { rows: unknownGroup, date: SCRUTIN.votingDate },
      { rows: outsidePeriod, date: new Date("2025-09-05T00:00:00Z") },
      { rows: [row({ forCount: 1 })], date: SCRUTIN.votingDate },
    ];
    for (const { rows, date } of cases) {
      const view = officialGroupCountsView({
        snapshot: snapshot(rows),
        organes: ORGANES,
        scrutin: { ...SCRUTIN, votingDate: date },
      });
      expect(view).toMatchObject({ kind: "withheld", reason: UNRELIABLE_REASON });
      expect(JSON.stringify(view)).not.toMatch(/source|anomalie|officiel/i);
    }
  });

  it("gives a factual detail that points at the unknown reference", () => {
    const view = officialGroupCountsView({
      snapshot: snapshot([row({ organeRef: "PO0" })]),
      organes: ORGANES,
      scrutin: SCRUTIN,
    });
    expect(view).toMatchObject({
      detail: "La référence PO0 ne figure pas dans le référentiel des organes importé.",
    });
  });
});

describe("computedPositionsNote", () => {
  it("says the positions are computed from the current group, not published", () => {
    expect(computedPositionsNote("AN")).toContain("groupe actuel de chaque député");
    expect(computedPositionsNote("AN")).toContain(
      "pas des positions publiées par l'Assemblée nationale"
    );
  });

  it("names the Senate and its members for a Senate scrutin", () => {
    expect(computedPositionsNote("SENAT")).toContain("chaque sénateur");
    expect(computedPositionsNote("SENAT")).toContain("publiées par le Sénat");
  });
});

describe("officialSourceOf", () => {
  it("recognizes the institution that matches the chamber", () => {
    expect(officialSourceOf("https://www.assemblee-nationale.fr/dyn/17/scrutins/12", "AN")).toEqual(
      {
        label: "Assemblée nationale",
        url: "https://www.assemblee-nationale.fr/dyn/17/scrutins/12",
      }
    );
    expect(
      officialSourceOf("https://www.senat.fr/scrutin-public/2023/scr2023-1.html", "SENAT")
    ).toMatchObject({ label: "Sénat" });
  });

  it("does not call a third-party or missing source official", () => {
    expect(officialSourceOf("https://www.nosdeputes.fr/scrutin/1", "AN")).toBeNull();
    expect(officialSourceOf(null, "AN")).toBeNull();
    expect(officialSourceOf("pas une url", "AN")).toBeNull();
  });

  it("rejects a lookalike host and a source of the wrong chamber", () => {
    expect(officialSourceOf("https://www.assemblee-nationale.fr.evil.example/x", "AN")).toBeNull();
    expect(officialSourceOf("https://www.senat.fr/x", "AN")).toBeNull();
    expect(officialSourceOf("http://www.assemblee-nationale.fr/x", "AN")).toBeNull();
  });
});
