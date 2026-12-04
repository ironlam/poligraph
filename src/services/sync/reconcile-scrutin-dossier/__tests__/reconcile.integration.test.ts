import { describe, it, expect } from "vitest";
import { computeTransitions } from "../index";
import { buildDossierMaps, type ParsedDossier } from "../maps";

// computeTransitions is the pure decision core extracted from reconcileScrutinDossier,
// so the self-healing / applyClears policy is unit-testable without network or DB.

const DRONE: ParsedDossier = {
  externalId: "DRONE",
  titre: "aéronefs télépilotés cultures",
  reunionRefs: ["RU"],
  voteRefs: [],
};
const FRAUDES: ParsedDossier = {
  externalId: "FRAUDES",
  titre: "fraudes aux aides publiques",
  reunionRefs: ["RU"],
  voteRefs: [],
};
const maps = buildDossierMaps([DRONE, FRAUDES]);
const dossierIdByExt = new Map([
  ["DRONE", "d-drone"],
  ["FRAUDES", "d-fraudes"],
]);

describe("computeTransitions", () => {
  it("re-points a scrutin wrongly assigned to the drone dossier", () => {
    const t = computeTransitions(
      [
        {
          scrutinId: "s1",
          externalId: "V620",
          seanceRef: "RU",
          title: "proposition de loi contre toutes les fraudes aux aides publiques",
          previousDossierId: "d-drone",
        },
      ],
      maps,
      dossierIdByExt,
      { applyClears: false, repairRunId: "run1" }
    );
    expect(t[0]!.action).toBe("REPOINT");
    expect(t[0]!.appliedDossierId).toBe("d-fraudes");
  });

  it("creates a NEW_LINK when a scrutin has no previous dossier and resolves to one", () => {
    const t = computeTransitions(
      [
        {
          scrutinId: "s3",
          externalId: "V621",
          seanceRef: "RU",
          title: "proposition de loi contre toutes les fraudes aux aides publiques",
          previousDossierId: null,
        },
      ],
      maps,
      dossierIdByExt,
      { applyClears: false, repairRunId: "run1" }
    );
    expect(t[0]!.action).toBe("NEW_LINK");
    expect(t[0]!.appliedDossierId).toBe("d-fraudes");
  });

  it("keeps (does not clear) an ambiguous currently-linked scrutin when applyClears=false", () => {
    const ambiguous = buildDossierMaps([
      {
        externalId: "A",
        titre: "transports urbains collectifs",
        reunionRefs: ["RU2"],
        voteRefs: [],
      },
      {
        externalId: "B",
        titre: "transports urbains individuels",
        reunionRefs: ["RU2"],
        voteRefs: [],
      },
    ]);
    const t = computeTransitions(
      [
        {
          scrutinId: "s2",
          externalId: "V",
          seanceRef: "RU2",
          title: "proposition de loi transports urbains",
          previousDossierId: "d-a",
        },
      ],
      ambiguous,
      new Map([
        ["A", "d-a"],
        ["B", "d-b"],
      ]),
      { applyClears: false, repairRunId: "run1" }
    );
    expect(t[0]!.resolution).toBe("AMBIGUOUS");
    expect(t[0]!.action).toBe("KEEP");
    expect(t[0]!.appliedDossierId).toBe("d-a");
  });

  it("clears the same scrutin under applyClears=true", () => {
    const ambiguous = buildDossierMaps([
      {
        externalId: "A",
        titre: "transports urbains collectifs",
        reunionRefs: ["RU2"],
        voteRefs: [],
      },
      {
        externalId: "B",
        titre: "transports urbains individuels",
        reunionRefs: ["RU2"],
        voteRefs: [],
      },
    ]);
    const t = computeTransitions(
      [
        {
          scrutinId: "s2",
          externalId: "V",
          seanceRef: "RU2",
          title: "proposition de loi transports urbains",
          previousDossierId: "d-a",
        },
      ],
      ambiguous,
      new Map([
        ["A", "d-a"],
        ["B", "d-b"],
      ]),
      { applyClears: true, repairRunId: "run1" }
    );
    expect(t[0]!.action).toBe("CLEAR");
    expect(t[0]!.appliedDossierId).toBeNull();
  });

  it("keeps an ambiguous link when the official ref does not beat the other candidate", () => {
    const ambiguous = buildDossierMaps([
      {
        externalId: "A",
        titre: "transports urbains collectifs",
        reunionRefs: ["RU2"],
        voteRefs: [],
      },
      {
        externalId: "B",
        titre: "transports urbains individuels",
        reunionRefs: ["RU2"],
        voteRefs: [],
      },
    ]);
    const t = computeTransitions(
      [
        {
          scrutinId: "s2",
          externalId: "V",
          seanceRef: "RU2",
          title: "proposition de loi transports urbains",
          previousDossierId: "d-a",
          officialDossierRef: "B",
        },
      ],
      ambiguous,
      new Map([
        ["A", "d-a"],
        ["B", "d-b"],
      ]),
      { applyClears: false, repairRunId: "run1" }
    );
    expect(t[0]!.resolution).toBe("AMBIGUOUS");
    expect(t[0]!.action).toBe("KEEP");
    expect(t[0]!.appliedDossierId).toBe("d-a");
  });

  it("second identical pass yields no applied transitions (idempotent)", () => {
    const t = computeTransitions(
      [
        {
          scrutinId: "s1",
          externalId: "V620",
          seanceRef: "RU",
          title: "proposition de loi contre toutes les fraudes aux aides publiques",
          previousDossierId: "d-fraudes",
        },
      ],
      maps,
      dossierIdByExt,
      { applyClears: false, repairRunId: "run1" }
    );
    expect(t[0]!.action).toBe("NOOP");
  });
});

// Shapes taken from the AN open data of 2026-12-04. The motion and
// "engagement de responsabilité" dossiers (MOTION_*) are never imported, so
// they are absent from dossierIdByExt.
describe("computeTransitions, conflicts found on 2026-12-04", () => {
  const FIN_DE_VIE: ParsedDossier = {
    externalId: "DLR5L17N51670",
    titre: "Fin de vie",
    reunionRefs: ["S30359"],
    voteRefs: [],
  };
  const MOTION_49_2: ParsedDossier = {
    externalId: "DLR5L17N53821",
    titre: "Motion de censure déposée en application de l'article 49, alinéa 2",
    reunionRefs: ["S30359"],
    voteRefs: ["VTANR5L17V5730"],
  };
  const PLF_2026: ParsedDossier = {
    externalId: "DLR5L17N52428",
    titre: "Projet de loi de finances pour 2026",
    reunionRefs: ["S30181"],
    voteRefs: ["VTANR5L17V5193"],
  };
  const ENGAGEMENT_49_3: ParsedDossier = {
    externalId: "DLR5L17N53619",
    titre: "Engagement de la responsabilité du Gouvernement",
    reunionRefs: ["S30181"],
    voteRefs: ["VTANR5L17V5193"],
  };
  const TZCLD: ParsedDossier = {
    externalId: "DLR5L17N51962",
    titre:
      "Exercer l'accès à l'emploi, pérenniser et étendre l'expérimentation Territoires zéro chômeur",
    reunionRefs: ["S30181", "S31056"],
    voteRefs: [],
  };
  const PLF_2027: ParsedDossier = {
    externalId: "DLR5L17N54629",
    titre: "Projet de loi de finances pour 2027",
    reunionRefs: ["S30941"],
    voteRefs: [],
  };
  // The AN files the PLF 2027 rejection motion under the PLFSS 2027 dossier.
  const PLFSS_2027: ParsedDossier = {
    externalId: "DLR5L17N54951",
    titre: "Projet de loi de financement de la sécurité sociale pour 2027",
    reunionRefs: ["S30941"],
    voteRefs: ["VTANR5L17V8707"],
  };
  const VIE_CHERE: ParsedDossier = {
    externalId: "DLR5L17N51095",
    titre:
      "Proposition de loi visant à lutter contre la vie chère en renforçant le droit de la concurrence et de la régulation économique outre-mer",
    reunionRefs: ["S31056"],
    voteRefs: [],
  };
  const maps = buildDossierMaps([
    FIN_DE_VIE,
    MOTION_49_2,
    PLF_2026,
    ENGAGEMENT_49_3,
    TZCLD,
    PLF_2027,
    PLFSS_2027,
    VIE_CHERE,
  ]);
  const held = new Map(
    [FIN_DE_VIE, PLF_2026, TZCLD, PLF_2027, PLFSS_2027, VIE_CHERE].map((d) => [
      d.externalId,
      `db-${d.externalId}`,
    ])
  );
  const run = (row: {
    externalId: string;
    seanceRef: string;
    title: string;
    previous: string | null;
    officialDossierRef?: string | null;
  }) =>
    computeTransitions(
      [
        {
          scrutinId: "s",
          externalId: row.externalId,
          seanceRef: row.seanceRef,
          title: row.title,
          previousDossierId: row.previous ? `db-${row.previous}` : null,
          officialDossierRef: row.officialDossierRef ?? null,
        },
      ],
      maps,
      held,
      { applyClears: false, repairRunId: "run" }
    )[0]!;

  it("clears a 49-2 censure motion linked to the text debated in the same sitting", () => {
    const t = run({
      externalId: "VTANR5L17V5730",
      seanceRef: "S30359",
      title:
        "la motion de censure, déposée en application de l'article 49, alinéa 2, de la Constitution, par M. Jean-Philippe Tanguy et 31 membres.",
      previous: FIN_DE_VIE.externalId,
    });
    expect(t.resolution).toBe("VOTE_REF");
    expect(t.action).toBe("CLEAR");
    expect(t.appliedDossierId).toBeNull();
  });

  it("re-points a 49-3 motion to the text when its voteRef also names the engagement dossier", () => {
    const t = run({
      externalId: "VTANR5L17V5193",
      seanceRef: "S30181",
      title:
        "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par Mme Cyrielle Chatelain et 110 députés.",
      previous: TZCLD.externalId,
    });
    expect(t.action).toBe("REPOINT");
    expect(t.appliedDossierId).toBe(`db-${PLF_2026.externalId}`);
  });

  it("follows the official dossier ref when the title backs it against the voteRef", () => {
    const t = run({
      externalId: "VTANR5L17V8707",
      seanceRef: "S30941",
      title:
        "la motion de rejet préalable, déposée par M. Boris Vallaud, du projet de loi de finances pour 2027 (première lecture).",
      previous: PLFSS_2027.externalId,
      officialDossierRef: PLF_2027.externalId,
    });
    expect(t.resolution).toBe("OFFICIAL_DOSSIER_REF");
    expect(t.action).toBe("REPOINT");
    expect(t.appliedDossierId).toBe(`db-${PLF_2027.externalId}`);
  });

  it("ignores an official dossier ref that the title contradicts", () => {
    const t = run({
      externalId: "VTANR5L17V10063",
      seanceRef: "S31056",
      title:
        "l'amendement n° 29 de M. Rivière à l'article premier de la proposition de loi visant à lutter contre la vie chère en renforçant le droit de la concurrence et de la régulation économique outre-mer (première lecture).",
      previous: VIE_CHERE.externalId,
      officialDossierRef: TZCLD.externalId,
    });
    expect(t.resolution).toBe("TITLE_MATCH");
    expect(t.action).toBe("NOOP");
    expect(t.appliedDossierId).toBe(`db-${VIE_CHERE.externalId}`);
  });
});
