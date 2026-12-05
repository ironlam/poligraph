import { describe, expect, it } from "vitest";
import {
  buildTextProgress,
  canShowTextChapter,
  dossierKindLine,
  parisDay,
  readingOf,
  scrutinMotionKind,
} from "../text-progress";
import type { DossierTimelineEntry } from "@/types/legislation";

const d = (day: string) => `${day}T00:00:00.000+01:00`;
const act = (code: string, day: string | null, extra: Partial<DossierTimelineEntry> = {}) =>
  ({
    code,
    label: code,
    date: day ? d(day) : null,
    chamber: "AN",
    ...extra,
  }) as DossierTimelineEntry;

// Shape of the « coupes rases » dossier on 2026-12-03 (scrutin n° 10348).
const forets: DossierTimelineEntry[] = [
  {
    ...act("AN1", null),
    children: [
      act("AN1-DEPOT", "2026-10-20"),
      {
        ...act("AN1-COM", null),
        children: [
          {
            ...act("AN1-COM-FOND", null),
            children: [
              act("AN1-COM-FOND-SAISIE", "2026-10-20"),
              act("AN1-COM-FOND-RAPPORT", "2026-11-25"),
            ],
          },
        ],
      },
      {
        ...act("AN1-DEBATS", null),
        children: [act("AN1-DEBATS-SEANCE", "2026-12-03"), act("AN1-DEBATS-SEANCE", "2026-12-03")],
      },
    ],
  },
];

const base = {
  status: "EN_COURS" as const,
  filingDate: null,
  scrutinExternalId: "VTANR5L17V10348",
  votingDate: new Date("2026-12-03T00:00:00Z"),
  chamber: "AN" as const,
  motion: null,
};

describe("parisDay", () => {
  it("reads the Paris calendar day of an AN timestamp", () => {
    expect(parisDay("2026-10-20T00:00:00.000+02:00")).toBe("2026-10-20");
    expect(parisDay("2026-10-19T23:30:00.000Z")).toBe("2026-10-20");
    expect(parisDay(null)).toBeNull();
  });
});

describe("readingOf", () => {
  it("maps act codes to readings", () => {
    expect(readingOf("AN1-DEBATS-SEANCE")).toEqual({ kind: "first", chamber: "AN" });
    expect(readingOf("SN2-DEBATS-DEC")).toEqual({ kind: "second", chamber: "SN" });
    expect(readingOf("CMP-DEBATS-AN-SEANCE")).toEqual({ kind: "cmp" });
    expect(readingOf("ANNLEC-DEBATS-SEANCE")).toEqual({ kind: "nouvelle", chamber: "AN" });
    expect(readingOf("ANLDEF-DEBATS-DEC")).toEqual({ kind: "definitive", chamber: "AN" });
    expect(readingOf("PROM-PUB")).toBeNull();
    expect(readingOf("CC-SAISIE-AN")).toBeNull();
  });
});

describe("buildTextProgress", () => {
  it("places an amendment vote of the first reading on the sitting step", () => {
    const v = buildTextProgress({ ...base, timeline: forets });
    expect(v.steps.map((s) => s.state)).toEqual([
      "done",
      "done",
      "started",
      "todo",
      "todo",
      "todo",
    ]);
    expect(v.steps.map((s) => s.isVoteStep)).toEqual([false, false, true, false, false, false]);
    expect(v.steps[0]!.detail).toBe("Le 20 octobre 2026");
    expect(v.steps[1]!.detail).toBe("Rapport déposé le 25 novembre 2026");
    expect(v.steps[2]!.detail).toBe(
      "Assemblée, première lecture. Examen commencé le 3 décembre 2026"
    );
    expect(v.votePlacement).toBe(
      "Ce vote a eu lieu en séance publique, en première lecture à l'Assemblée."
    );
    expect(v.textSituation).toBe(
      "Aucune décision de l'Assemblée sur l'ensemble du texte en première lecture n'est enregistrée dans les données à ce jour."
    );
    expect(v.ariaLabel).toContain(
      "Étape 3, Séance publique : en cours. Assemblée, première lecture. Examen commencé le 3 décembre 2026. Ce vote a eu lieu à cette étape."
    );
    expect(v.ariaLabel).toContain("Étape 4, Navette : à venir. Étape 5");
  });

  it("never claims there was no vote on the whole text once a decision act exists", () => {
    const decided = structuredClone(forets);
    decided[0]!.children![2]!.children!.push(act("AN1-DEBATS-DEC", "2026-12-04"));
    const v = buildTextProgress({ ...base, timeline: decided });
    expect(v.textSituation).toBe(
      "L'Assemblée s'est prononcée sur l'ensemble du texte en première lecture le 4 décembre 2026."
    );
    expect(v.steps[2]!.state).toBe("done");
  });

  it("uses the exact voteRef of a decision act before the date", () => {
    const tl = [
      act("AN1-DEPOT", "2024-01-10"),
      act("AN1-DEBATS-DEC", "2024-02-01", { voteRefs: ["VTANR5L16V500"] }),
      act("SN1-DEPOT", "2024-02-02"),
      act("CMP-DEBATS-AN-DEC", "2024-03-01", { voteRefs: ["VTANR5L16V900"] }),
    ];
    const first = buildTextProgress({
      ...base,
      timeline: tl,
      scrutinExternalId: "VTANR5L16V500",
      votingDate: new Date("2030-01-01T00:00:00Z"),
    });
    expect(first.steps.findIndex((s) => s.isVoteStep)).toBe(2);
    const cmp = buildTextProgress({ ...base, timeline: tl, scrutinExternalId: "VTANR5L16V900" });
    expect(cmp.steps.findIndex((s) => s.isVoteStep)).toBe(3);
    expect(cmp.votePlacement).toBe(
      "Ce vote a eu lieu en séance publique, sur le texte de la commission mixte paritaire."
    );
  });

  it("treats the Assemblée first reading of a Senate text as the shuttle", () => {
    const tl = [
      act("SN1-DEPOT", "2025-01-05"),
      act("SN1-COM-FOND-RAPPORT", "2025-02-01"),
      act("SN1-DEBATS-DEC", "2025-02-10"),
      act("AN1-DEPOT", "2025-02-11"),
      act("AN1-DEBATS-SEANCE", "2025-04-02"),
    ];
    const v = buildTextProgress({
      ...base,
      timeline: tl,
      votingDate: new Date("2025-04-02T00:00:00Z"),
    });
    expect(v.steps.map((s) => s.state)).toEqual([
      "done",
      "done",
      "done",
      "started",
      "todo",
      "todo",
    ]);
    expect(v.steps.findIndex((s) => s.isVoteStep)).toBe(3);
    expect(v.steps[2]!.detail).toBe("Sénat, décision le 10 février 2025");
  });

  it("only marks final adoption once a referral or the promulgation proves it", () => {
    const tl = [
      act("AN1-DEPOT", "2024-01-10"),
      act("AN1-DEBATS-DEC", "2024-02-01"),
      act("SN1-DEPOT", "2024-02-02"),
      act("CMP-DEBATS-SN-DEC", "2024-03-01"),
    ];
    const v = buildTextProgress({ ...base, timeline: tl });
    expect(v.steps[4]!.state).toBe("todo");

    const cc = buildTextProgress({
      ...base,
      status: "CONSEIL_CONSTITUTIONNEL",
      timeline: [...tl, act("CC-SAISIE-AN", "2024-03-05")],
    });
    expect(cc.steps.map((s) => s.state)).toEqual([
      "done",
      "done",
      "done",
      "done",
      "done",
      "started",
    ]);
    expect(cc.steps[4]!.detail).toBe("Le 1er mars 2024");
    expect(cc.textSituation).toBe("Le Conseil constitutionnel a été saisi le 5 mars 2024.");

    const prom = buildTextProgress({
      ...base,
      status: "ADOPTE",
      timeline: [...tl, act("PROM-PUB", "2024-03-20")],
    });
    expect(prom.steps.every((s) => s.state === "done")).toBe(true);
    expect(prom.textSituation).toBe("Le texte a été promulgué le 20 mars 2024.");
  });

  it("marks the steps not reached by a text that ended", () => {
    for (const [status, sentence] of [
      [
        "CADUQUE",
        "Le texte est devenu caduc : il n'a pas été adopté avant la fin de la législature.",
      ],
      ["RETIRE", "Le texte a été retiré."],
      ["REJETE", "Le texte est enregistré comme rejeté."],
    ] as const) {
      const v = buildTextProgress({ ...base, status, timeline: forets });
      expect(v.steps.map((s) => s.state)).toEqual([
        "done",
        "done",
        "started",
        "not_reached",
        "not_reached",
        "not_reached",
      ]);
      expect(v.steps[3]!.detail).toBe("Non atteinte");
      expect(v.textSituation).toBe(sentence);
    }
  });

  it("keeps a REJETE_NAVETTE text in the normal procedure", () => {
    const v = buildTextProgress({ ...base, status: "REJETE_NAVETTE", timeline: forets });
    expect(v.steps[3]!.state).toBe("todo");
  });

  it("does not place a vote the timeline cannot place", () => {
    const v = buildTextProgress({
      ...base,
      timeline: forets,
      votingDate: new Date("2026-12-10T00:00:00Z"),
    });
    expect(v.steps.some((s) => s.isVoteStep)).toBe(false);
    expect(v.votePlacement).toBeNull();
    expect(v.textSituation).toBeNull();
  });

  it("falls back to the filing date without a dated deposit", () => {
    const v = buildTextProgress({
      ...base,
      timeline: [act("AN1-DEPOT", null)],
      filingDate: new Date("2026-10-19T22:00:00.000Z"),
    });
    // Stored at 22:00 UTC, the Paris day is the 20th.
    expect(v.steps[0]!.detail).toBe("Le 20 octobre 2026");
    expect(v.steps[1]!.state).toBe("todo");
  });
});

describe("dossierKindLine", () => {
  const a = (fullName: string) => ({ fullName });
  it("names the kind of text and the authors of a member's bill", () => {
    expect(dossierKindLine("PJL 1906", [a("X")])).toBe("Projet de loi");
    expect(dossierKindLine("PPL 55141", [a("Hendrik Davi")])).toBe(
      "Proposition de loi de Hendrik Davi"
    );
    expect(dossierKindLine("PPL 1", [a("A"), a("B")])).toBe("Proposition de loi de A et B");
    expect(dossierKindLine("PPL 1", [a("A"), a("B"), a("C"), a("D")])).toBe(
      "Proposition de loi de A, B et 2 autres"
    );
    expect(dossierKindLine("PPL 1", [])).toBe("Proposition de loi");
    expect(dossierKindLine(null, [a("A")])).toBeNull();
  });
});

describe("motions", () => {
  it.each([
    [
      "la motion de censure déposée en application de l'article 49, alinéa 2, de la Constitution, par Mme Mathilde Panot et 57 députés.",
      "censure-49-2",
    ],
    [
      "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution, par Mme Marine Le Pen et 104 députés.",
      "censure-49-3",
    ],
    [
      "la motion de rejet préalable, déposée par Mme Mathilde Panot, du projet de loi de finances de fin de gestion pour 2026 (texte de la commission mixte paritaire).",
      "rejet-prealable",
    ],
    ["la motion de rejet péalable, déposée par M. X (première lecture).", "rejet-prealable"],
    ["la motion référendaire, déposée par M. X", "autre"],
    ["l'amendement n° 72 de Mme Florence Goulet à l'article premier", null],
    ["l'ensemble du projet de loi (première lecture).", null],
  ])("%s", (title, kind) => {
    expect(scrutinMotionKind(title)).toBe(kind);
  });

  it("hides the chapter for a 49-2 censure motion and for a contradicted dossier link", () => {
    const ok = {
      motion: null,
      officialDossierRef: "DLR5L17N1",
      dossierExternalId: "DLR5L17N1",
      dossierNumber: "PPL 55141",
    };
    expect(canShowTextChapter(ok)).toBe(true);
    expect(canShowTextChapter({ ...ok, officialDossierRef: null })).toBe(true);
    expect(canShowTextChapter({ ...ok, motion: "censure-49-3" })).toBe(true);
    expect(canShowTextChapter({ ...ok, motion: "censure-49-2" })).toBe(false);
    // Scrutin V8707 (rejet préalable of the PLF 2027) attached to the PLFSS 2027 dossier.
    expect(
      canShowTextChapter({
        ...ok,
        officialDossierRef: "DLR5L17N54629",
        dossierExternalId: "DLR5L17N54951",
      })
    ).toBe(false);
  });

  it("draws the six steps for bills only, not for a resolution or an unknown procedure", () => {
    const ok = {
      motion: null,
      officialDossierRef: null,
      dossierExternalId: "DLR5L17N1",
      dossierNumber: "PJL 1906",
    };
    expect(canShowTextChapter(ok)).toBe(true);
    expect(canShowTextChapter({ ...ok, dossierNumber: "PPR 2345" })).toBe(false);
    expect(canShowTextChapter({ ...ok, dossierNumber: null })).toBe(false);
  });

  const tl = [
    act("AN1-DEPOT", "2025-01-10"),
    act("AN1-DEBATS-DEC", "2025-02-01"),
    act("SN1-DEPOT", "2025-02-02"),
    act("AN2-DEBATS-SEANCE", "2026-02-02"),
  ];
  const at = { ...base, timeline: tl, votingDate: new Date("2026-02-02T00:00:00Z") };

  it("says a 49-3 censure motion answers the Government on this text", () => {
    const v = buildTextProgress({ ...at, motion: "censure-49-3" });
    expect(v.votePlacement).toBe(
      "Cette motion de censure répond à l'engagement de la responsabilité du Gouvernement sur ce texte (article 49, alinéa 3, de la Constitution). Elle a été votée en deuxième lecture à l'Assemblée."
    );
  });

  it("places a motion of prior rejection in its reading", () => {
    const v = buildTextProgress({ ...at, motion: "rejet-prealable" });
    expect(v.votePlacement).toBe(
      "Cette motion de rejet préalable a été votée en séance publique, en deuxième lecture à l'Assemblée."
    );
  });
});
