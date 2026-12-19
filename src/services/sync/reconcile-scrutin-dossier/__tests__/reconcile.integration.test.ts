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

// Shapes from the AN open data of 2026-12-18: an "engagement de la responsabilité" dossier names
// the budget text in its title, carries no voteRef, and is never imported.
describe("computeTransitions, 49-3 censure motions on a budget text", () => {
  const PLF_2027: ParsedDossier = {
    externalId: "DLR5L17N54629",
    titre: "Projet de loi de finances pour 2027",
    reunionRefs: [],
    voteRefs: [],
  };
  const PLFSS_2027: ParsedDossier = {
    externalId: "DLR5L17N54951",
    titre: "Projet de loi de financement de la sécurité sociale pour 2027",
    reunionRefs: [],
    voteRefs: [],
  };
  const ENGAGEMENT_PLF: ParsedDossier = {
    externalId: "DLR5L17N55398",
    titre:
      "Engagement de la responsabilité du Gouvernement sur la première partie du projet de loi de finances pour 2027",
    reunionRefs: [],
    voteRefs: [],
  };
  const ENGAGEMENT_PLFSS: ParsedDossier = {
    externalId: "DLR5L17N55396",
    titre:
      "Engagement de la responsabilité du Gouvernement sur la deuxième partie et l'article liminaire du projet de loi de financement  de la sécurité sociale pour 2027 de M. le Premier ministre",
    reunionRefs: [],
    voteRefs: [],
  };
  const MOTION_49_2: ParsedDossier = {
    externalId: "DLR5L17N54613",
    titre: "Motion de censure déposée en application de l'article 49, alinéa 2, de la Constitution",
    reunionRefs: [],
    voteRefs: [],
  };
  const maps = buildDossierMaps([
    PLF_2027,
    PLFSS_2027,
    ENGAGEMENT_PLF,
    ENGAGEMENT_PLFSS,
    MOTION_49_2,
  ]);
  const held = new Map([
    [PLF_2027.externalId, "db-plf"],
    [PLFSS_2027.externalId, "db-plfss"],
  ]);
  const CENSURE_49_3 =
    "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par M. Boris Vallaud et 68 membres.";
  const run = (title: string, officialDossierRef: string | null, previous: string | null = null) =>
    computeTransitions(
      [
        {
          scrutinId: "s",
          externalId: "VTANR5L17V10424",
          seanceRef: null,
          title,
          previousDossierId: previous,
          officialDossierRef,
        },
      ],
      maps,
      held,
      { applyClears: false, repairRunId: "run" }
    )[0]!;

  it("rattache la motion au PLF que nomme le dossier d'engagement", () => {
    const t = run(CENSURE_49_3, ENGAGEMENT_PLF.externalId);
    expect(t.resolution).toBe("OFFICIAL_DOSSIER_REF");
    expect(t.action).toBe("NEW_LINK");
    expect(t.appliedDossierId).toBe("db-plf");
  });

  it("rattache la motion au PLFSS quand le dossier d'engagement le nomme", () => {
    expect(run(CENSURE_49_3, ENGAGEMENT_PLFSS.externalId).appliedDossierId).toBe("db-plfss");
  });

  it("laisse seule une motion sans référence officielle", () => {
    const t = run(CENSURE_49_3, null);
    expect(t.action).toBe("NOOP");
    expect(t.appliedDossierId).toBeNull();
  });

  it("laisse seule une motion dont le dossier d'engagement manque au fichier de l'AN", () => {
    const t = run(CENSURE_49_3, "DLR5L17N55411");
    expect(t.action).toBe("NOOP");
    expect(t.appliedDossierId).toBeNull();
  });

  // AN open data of 2026-12-19: the dossier file holds none of the engagements of 16 and 18
  // December, each scrutin file names its own, and the sitting of the 18th is also the housing
  // bill's, the only dossier that lists it.
  describe("dossier d'engagement absent du fichier des dossiers", () => {
    const LOGEMENT: ParsedDossier = {
      externalId: "DLR5L17N54608",
      titre: "La relance et la décentralisation du logement",
      reunionRefs: ["RUANR5L17S2027IDS31135"],
      voteRefs: [],
    };
    const mapsWithSitting = buildDossierMaps([PLF_2027, PLFSS_2027, LOGEMENT]);
    const heldWithSitting = new Map([...held, [LOGEMENT.externalId, "db-logement"]]);
    const motion = (
      externalId: string,
      officialDossierRef: string,
      officialDossierTitle: string | null,
      seanceRef: string | null,
      previousDossierId: string | null
    ) =>
      computeTransitions(
        [
          {
            scrutinId: "s",
            externalId,
            seanceRef,
            title: CENSURE_49_3,
            previousDossierId,
            officialDossierRef,
            officialDossierTitle,
          },
        ],
        mapsWithSitting,
        heldWithSitting,
        { applyClears: false, repairRunId: "run" }
      )[0]!;

    it.each([
      [
        "VTANR5L17V10503",
        "DLR5L17N55446",
        "Engagement de la responsabilité du Gouvernement sur le vote en lecture définitive du projet de loi de financement de la sécurité sociale pour 2027",
        "db-plfss",
      ],
      [
        "VTANR5L17V10505",
        "DLR5L17N55447",
        "Engagement de la responsabilité du Gouvernement sur le vote en lecture définitive du projet de loi de finances pour 2027",
        "db-plf",
      ],
    ])(
      "détache %s du texte de la même séance et le rattache au budget",
      (uid, ref, libelle, to) => {
        const t = motion(uid, ref, libelle, "RUANR5L17S2027IDS31135", "db-logement");
        expect(t.action).toBe("REPOINT");
        expect(t.resolution).toBe("OFFICIAL_DOSSIER_REF");
        expect(t.appliedDossierId).toBe(to);
      }
    );

    it.each([
      [
        "VTANR5L17V10460",
        "DLR5L17N55411",
        "Engagement de la responsabilité du Gouvernement sur la troisième partie et l'ensemble du projet de loi de financement de la sécurité sociale pour 2027",
        "db-plfss",
      ],
      [
        "VTANR5L17V10462",
        "DLR5L17N55412",
        "Engagement de la responsabilité du Gouvernement sur la seconde partie du projet de loi de finances pour 2027",
        "db-plf",
      ],
    ])("rattache %s, resté sans dossier, au budget", (uid, ref, libelle, to) => {
      const t = motion(uid, ref, libelle, null, null);
      expect(t.action).toBe("NEW_LINK");
      expect(t.appliedDossierId).toBe(to);
    });

    it("ne rattache pas une motion du 49.3 au seul texte de sa séance", () => {
      const t = motion("VTANR5L17V10503", "DLR5L17N55446", null, "RUANR5L17S2027IDS31135", null);
      expect(t.action).toBe("NOOP");
      expect(t.appliedDossierId).toBeNull();
    });

    it("ne prend pas pour une référence de vote le texte détenu d'une séance partagée", () => {
      // The sitting holds an unimported motion dossier whose title matches, and the housing
      // bill: neither lists the scrutin, so the housing bill is no voteRef candidate.
      const MOTION_DOSSIER: ParsedDossier = {
        externalId: "DLR5L17N55450",
        titre:
          "Motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution",
        reunionRefs: ["RUANR5L17S2027IDS31135"],
        voteRefs: [],
      };
      const t = computeTransitions(
        [
          {
            scrutinId: "s",
            externalId: "VTANR5L17V10503",
            seanceRef: "RUANR5L17S2027IDS31135",
            title: CENSURE_49_3,
            previousDossierId: null,
            officialDossierRef: null,
          },
        ],
        buildDossierMaps([PLF_2027, PLFSS_2027, LOGEMENT, MOTION_DOSSIER]),
        heldWithSitting,
        { applyClears: false, repairRunId: "run" }
      )[0]!;
      expect(t.resolution).not.toBe("VOTE_REF");
      expect(t.appliedDossierId).toBeNull();
    });

    it("ne lit pas un libellé qui n'est pas un engagement de responsabilité", () => {
      const t = motion(
        "VTANR5L17V10505",
        "DLR5L17N55447",
        "Projet de loi de finances pour 2027",
        null,
        null
      );
      expect(t.appliedDossierId).toBeNull();
    });
  });

  it("ne rattache pas une motion du 49.2, même avec une référence officielle", () => {
    const t = run(
      "la motion de censure déposée en application de l'article 49, alinéa 2, de la Constitution par Mmes Cyrielle Chatelain.",
      MOTION_49_2.externalId
    );
    expect(t.appliedDossierId).toBeNull();
  });

  it("ne devine pas quand deux dossiers détenus portent le même texte", () => {
    const twice = new Map([...held, ["DLR5L17N99999", "db-other"]]);
    const dupMaps = buildDossierMaps([
      PLF_2027,
      { ...PLF_2027, externalId: "DLR5L17N99999" },
      ENGAGEMENT_PLF,
    ]);
    const t = computeTransitions(
      [
        {
          scrutinId: "s",
          externalId: "V",
          seanceRef: null,
          title: CENSURE_49_3,
          previousDossierId: null,
          officialDossierRef: ENGAGEMENT_PLF.externalId,
        },
      ],
      dupMaps,
      twice,
      { applyClears: false, repairRunId: "run" }
    )[0]!;
    expect(t.appliedDossierId).toBeNull();
  });
});
