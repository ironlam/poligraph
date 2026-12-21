import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: {} }));

import {
  buildBudgetData,
  buildPoliticianBudgetVotes,
  type BudgetDecision,
} from "@/lib/data/budget";

type Row = Parameters<typeof buildBudgetData>[0][number];

function row(over: Partial<Row> & Pick<Row, "id" | "title">): Row {
  return {
    slug: over.id,
    chamber: "AN",
    votingDate: new Date("2026-11-04T00:00:00Z"),
    result: "REJECTED",
    votesFor: 0,
    votesAgainst: 458,
    votesAbstain: 2,
    sourceUrl: null,
    dossierSlug: null,
    dossierTitle: null,
    dossierOfficialTitle: null,
    dossierStatus: null,
    engagementTitle: null,
    ...over,
  };
}

const PLF_PART = "la première partie du projet de loi de finances pour 2027 (première lecture).";
const PLFSS_ALL = "sur l'ensemble du projet de loi de financement de la sécurité sociale pour 2027";

const CENSURE_49_3 =
  "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par M. Boris Vallaud et 68 membres.";

describe("buildBudgetData", () => {
  it("range une motion de censure du 49.3 sous le texte de son dossier", () => {
    const data = buildBudgetData(
      [
        row({
          id: "m",
          title: CENSURE_49_3,
          votesFor: 271,
          votesAgainst: 0,
          dossierSlug: "plfss-2027",
          dossierTitle: "PLFSS 2027",
          dossierOfficialTitle: "Projet de loi de financement de la sécurité sociale pour 2027",
          dossierStatus: "EN_COURS",
        }),
        row({
          id: "n",
          title: CENSURE_49_3,
          dossierOfficialTitle: "Projet de loi de finances pour 2026",
        }),
      ],
      2027
    );

    expect(data.total).toBe(1);
    const [plf, plfss] = data.textes;
    expect(plf?.decisions).toEqual([]);
    expect(plfss?.decisions.map((d) => [d.id, d.etape])).toEqual([["m", "CENSURE_49_3"]]);
  });

  it("range une motion sous le texte que nomme son engagement, même liée à un autre dossier", () => {
    const engagement =
      "Engagement de la responsabilité du Gouvernement sur le vote en lecture définitive du projet de loi de finances pour 2027";
    const data = buildBudgetData(
      [
        row({
          id: "m",
          title: CENSURE_49_3,
          votesFor: 252,
          votesAgainst: 0,
          engagementTitle: engagement,
          dossierSlug: "logement",
          dossierTitle: "Logement",
          dossierOfficialTitle: "La relance et la décentralisation du logement",
          dossierStatus: "EN_COURS",
        }),
        row({ id: "sans-engagement", title: CENSURE_49_3 }),
      ],
      2027
    );

    const [plf] = data.textes;
    expect(plf?.decisions).toHaveLength(1);
    expect(plf?.decisions[0]).toMatchObject({ id: "m", engagementTitle: engagement });
    // The housing bill is not the budget's dossier.
    expect(plf?.dossier).toBeNull();
  });

  it("range chaque vote sous son texte et écarte ce que la règle ne retient pas", () => {
    const data = buildBudgetData(
      [
        row({
          id: "a",
          title: PLF_PART,
          dossierSlug: "plf-2027",
          dossierTitle: "PLF 2027",
          dossierStatus: "EN_COURS",
        }),
        row({ id: "b", title: PLFSS_ALL, chamber: "SENAT", result: "ADOPTED" }),
        row({
          id: "c",
          title: "l'ensemble du projet de loi de finances pour 2026 (lecture définitive).",
        }),
        row({ id: "d", title: "l'ensemble du projet de loi de finances rectificative pour 2027." }),
      ],
      2027
    );

    expect(data.total).toBe(2);
    const [plf, plfss] = data.textes;
    expect(plf?.texte).toBe("PLF");
    expect(plf?.decisions.map((d) => [d.id, d.etape])).toEqual([["a", "PARTIE_1"]]);
    expect(plf?.dossier).toEqual({
      slug: "plf-2027",
      title: "PLF 2027",
      status: "EN_COURS",
      constitutionalDecision: null,
    });
    expect(plfss?.decisions.map((d) => [d.id, d.etape])).toEqual([["b", "ENSEMBLE"]]);
    expect(plfss?.dossier).toBeNull();
  });

  it("garde les deux textes même sans aucun vote", () => {
    const data = buildBudgetData([], 2027);
    expect(data.total).toBe(0);
    expect(data.textes.map((t) => t.texte)).toEqual(["PLF", "PLFSS"]);
  });
});

function decision(id: string, chamber: "AN" | "SENAT", date: string): BudgetDecision {
  return {
    id,
    slug: id,
    title: PLF_PART,
    texte: "PLF",
    etape: "PARTIE_1",
    chamber,
    votingDate: new Date(date),
    result: "REJECTED",
    votesFor: 0,
    votesAgainst: 0,
    votesAbstain: 0,
    sourceUrl: null,
  };
}

describe("buildPoliticianBudgetVotes", () => {
  const decisions = [
    decision("an-oct", "AN", "2026-10-13T00:00:00Z"),
    decision("an-nov", "AN", "2026-11-04T00:00:00Z"),
    decision("senat-nov", "SENAT", "2026-11-29T00:00:00Z"),
  ];
  const depute = { type: "DEPUTE", startDate: new Date("2024-07-08T00:00:00Z"), endDate: null };

  it("ne retient que les votes de la chambre où la personne siège", () => {
    const rows = buildPoliticianBudgetVotes(decisions, new Map([["an-oct", "CONTRE"]]), [depute]);
    expect(rows.map((r) => [r.decision.id, r.position])).toEqual([
      ["an-oct", "CONTRE"],
      ["an-nov", null],
    ]);
  });

  it("n'affiche pas comme manquant un vote antérieur à l'arrivée ou postérieur au départ", () => {
    const arrived = { ...depute, startDate: new Date("2026-10-20T00:00:00Z") };
    expect(
      buildPoliticianBudgetVotes(decisions, new Map(), [arrived]).map((r) => r.decision.id)
    ).toEqual(["an-nov"]);

    const left = { ...depute, endDate: new Date("2026-10-20T00:00:00Z") };
    expect(
      buildPoliticianBudgetVotes(decisions, new Map(), [left]).map((r) => r.decision.id)
    ).toEqual(["an-oct"]);
  });

  it("ne montre une motion de censure qu'à qui l'a votée", () => {
    const censure = {
      ...decision("moc", "AN", "2026-12-16T00:00:00Z"),
      etape: "CENSURE_49_3" as const,
    };
    expect(
      buildPoliticianBudgetVotes([censure], new Map(), [depute]).map((r) => r.decision.id)
    ).toEqual([]);
    expect(
      buildPoliticianBudgetVotes([censure], new Map([["moc", "POUR"]]), [depute]).map((r) => [
        r.decision.id,
        r.position,
      ])
    ).toEqual([["moc", "POUR"]]);
  });

  it("garde toujours un vote enregistré et ne rend rien sans mandat parlementaire", () => {
    expect(
      buildPoliticianBudgetVotes(decisions, new Map([["senat-nov", "POUR"]]), []).map((r) => [
        r.decision.id,
        r.position,
      ])
    ).toEqual([["senat-nov", "POUR"]]);
    expect(
      buildPoliticianBudgetVotes(decisions, new Map(), [
        { type: "MAIRE", startDate: new Date("2020-01-01T00:00:00Z"), endDate: null },
      ])
    ).toEqual([]);
  });
});
