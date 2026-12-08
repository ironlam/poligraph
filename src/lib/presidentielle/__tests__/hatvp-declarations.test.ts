import { describe, expect, it } from "vitest";
import { MandateType } from "@/generated/prisma";
import { HATVP_OBLIGATIONS } from "@/config/hatvp-obligations";
import {
  buildCandidateDeclarations,
  candidatesDeclarationsHref,
  declarationsPageDescription,
  declarativeObligations,
  PRESIDENTIAL_2027_DECLARATIONS_DEADLINE,
  PRESIDENTIAL_2027_FIRST_ROUND,
  PRESIDENTIAL_HATVP_DECLARATIONS_PATH,
  summarizeCandidateDeclarations,
} from "@/lib/presidentielle/hatvp-declarations";

const HATVP_PAGE = "https://www.hatvp.fr/pages_nominatives/martin-alice";

function declaration(id: string, type: string, year: number, pdfUrl: string | null = null) {
  return { id, type, year, hatvpUrl: HATVP_PAGE, pdfUrl };
}

describe("déclarations d'une candidature", () => {
  it("rend le même gabarit, vide, pour une candidature sans déclaration ni mandat", () => {
    expect(buildCandidateDeclarations([], [])).toEqual({
      interests: [],
      assets: [],
      pending: [],
      hatvpUrl: null,
      obligations: [],
    });
  });

  it("garde le dernier dépôt en attente de chaque type, intérêts d'abord", () => {
    const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
    const page = "https://www.hatvp.fr/pages_nominatives/philippe-edouard";
    const row = buildCandidateDeclarations(
      [],
      [],
      [
        { type: "PATRIMOINE_MODIFICATION", depositedAt: day("2026-06-01"), hatvpUrl: page },
        { type: "INTERETS", depositedAt: day("2026-05-18"), hatvpUrl: page },
        { type: "INTERETS", depositedAt: day("2026-11-23"), hatvpUrl: page },
      ]
    );
    expect(row.pending).toEqual([
      { type: "INTERETS", label: "Intérêts et activités", depositedAt: day("2026-11-23") },
      {
        type: "PATRIMOINE_MODIFICATION",
        label: "Patrimoine, modification",
        depositedAt: day("2026-06-01"),
      },
    ]);
    expect(row.interests).toEqual([]);
    // The person's page is the one link a filing awaiting publication can give.
    expect(row.hatvpUrl).toBe(page);
    // Counted as nothing published.
    expect(summarizeCandidateDeclarations([row])).toEqual({
      candidacies: 1,
      withDeclaration: 0,
      declarations: 0,
    });
  });

  it("liste les déclarations d'intérêts avec leur document, de la plus récente à la plus ancienne", () => {
    const row = buildCandidateDeclarations(
      [
        declaration("i22", "INTERETS", 2022, "https://www.hatvp.fr/livraison/dossiers/a-dia22.pdf"),
        declaration("i24", "INTERETS", 2024, "https://www.hatvp.fr/livraison/dossiers/a-dia24.pdf"),
      ],
      []
    );
    expect(row.interests.map((line) => [line.year, line.url])).toEqual([
      [2024, "https://www.hatvp.fr/livraison/dossiers/a-dia24.pdf"],
      [2022, "https://www.hatvp.fr/livraison/dossiers/a-dia22.pdf"],
    ]);
    expect(row.assets).toEqual([]);
    expect(row.hatvpUrl).toBe(HATVP_PAGE);
  });

  it("ne donne aucun lien vers la déclaration de patrimoine d'un parlementaire", () => {
    // The stored URL is ignored on purpose: rows written before the sync stopped storing it.
    const row = buildCandidateDeclarations(
      [
        declaration(
          "p22",
          "PATRIMOINE_DEBUT_MANDAT",
          2022,
          "https://www.hatvp.fr/livraison/dossiers/martin-alice-dsp1-depute.pdf"
        ),
        declaration("p24", "PATRIMOINE_MODIFICATION", 2024),
      ],
      [MandateType.DEPUTE]
    );
    expect(row.assets).toEqual([
      { id: "p24", label: "Patrimoine, modification", year: 2024, url: null, unpublishedAt: null },
      {
        id: "p22",
        label: "Patrimoine, début de mandat",
        year: 2022,
        url: null,
        unpublishedAt: null,
      },
    ]);
    expect(row.obligations).toEqual([
      {
        label: "membre de l'Assemblée nationale",
        assets: "PREFECTURE",
        assetsLabel: "déclaration de patrimoine consultable en préfecture, non publiée en ligne",
        condition: null,
      },
    ]);
  });

  it("ne porte aucun montant, quelle que soit la candidature", () => {
    const row = buildCandidateDeclarations(
      [declaration("i24", "INTERETS", 2024), declaration("p22", "PATRIMOINE_FIN_MANDAT", 2022)],
      [MandateType.SENATEUR, MandateType.MAIRE]
    );
    expect(JSON.stringify(row)).not.toMatch(/€|euros?\b(?! de recettes)/);
    for (const line of [...row.interests, ...row.assets]) {
      expect(Object.keys(line).sort()).toEqual(["id", "label", "unpublishedAt", "url", "year"]);
    }
  });
});

describe("obligations déclaratives", () => {
  it("ne compte qu'une obligation pour plusieurs fonctions du même régime", () => {
    expect(
      declarativeObligations([MandateType.MINISTRE, MandateType.PREMIER_MINISTRE]).map(
        (obligation) => [obligation.label, obligation.assets]
      )
    ).toEqual([["membre du Gouvernement", "ONLINE"]]);
  });

  it("garde la condition de seuil d'un maire, sans la trancher", () => {
    const [maire] = declarativeObligations([MandateType.MAIRE]);
    expect(maire?.assets).toBe("NOT_PUBLIC");
    expect(maire?.condition).toBe("si la commune compte plus de 20 000 habitants");
  });

  it("n'invente rien pour un mandat sans obligation tirée du mandat seul", () => {
    expect(
      declarativeObligations([
        MandateType.CONSEILLER_MUNICIPAL,
        MandateType.CONSEILLER_REGIONAL,
        MandateType.PRESIDENT_PARTI,
      ])
    ).toEqual([]);
  });

  it("ne publie en ligne que le patrimoine des membres du Gouvernement", () => {
    const online = Object.entries(HATVP_OBLIGATIONS)
      .filter(([, obligation]) => obligation.assets === "ONLINE")
      .map(([type]) => type)
      .sort();
    expect(online).toEqual(["MINISTRE", "MINISTRE_DELEGUE", "PREMIER_MINISTRE", "SECRETAIRE_ETAT"]);
    for (const type of ["DEPUTE", "SENATEUR", "DEPUTE_EUROPEEN"] as const) {
      expect(HATVP_OBLIGATIONS[type]?.assets).toBe("PREFECTURE");
    }
  });
});

describe("chiffres et liens de la page", () => {
  it("compte les candidatures, celles qui ont une déclaration et les déclarations", () => {
    const rows = [
      buildCandidateDeclarations([], []),
      buildCandidateDeclarations(
        [declaration("a", "INTERETS", 2024), declaration("b", "PATRIMOINE_DEBUT_MANDAT", 2024)],
        []
      ),
    ];
    const totals = summarizeCandidateDeclarations(rows);
    expect(totals).toEqual({ candidacies: 2, withDeclaration: 1, declarations: 2 });

    // Withdrawn by the HATVP: still on the page, not counted as published.
    const withdrawn = buildCandidateDeclarations(
      [{ ...declaration("c", "INTERETS", 2020), unpublishedAt: new Date("2026-12-07T14:00:00Z") }],
      []
    );
    expect(withdrawn.interests).toHaveLength(1);
    expect(summarizeCandidateDeclarations([...rows, withdrawn])).toEqual({
      candidacies: 3,
      withDeclaration: 1,
      declarations: 2,
    });
    expect(declarationsPageDescription(totals)).toMatch(
      /^2 candidatures à la présidentielle 2027, 2 déclarations publiées par la HATVP pour 1 d'entre elles\./
    );
    expect(declarationsPageDescription(totals)).toMatch(/Sans montant ni classement\.$/);
  });

  it("publie quinze jours avant le premier tour", () => {
    const days =
      (PRESIDENTIAL_2027_FIRST_ROUND.getTime() -
        PRESIDENTIAL_2027_DECLARATIONS_DEADLINE.getTime()) /
      86_400_000;
    expect(days).toBe(15);
    expect(PRESIDENTIAL_2027_FIRST_ROUND.getUTCDay()).toBe(0);
  });

  it("ne lie une vérification qu'à une personne présente sur la page", () => {
    const candidates = [{ slug: "alice-martin" }, { slug: null }];
    expect(candidatesDeclarationsHref(["bruno-zola", "alice-martin"], candidates)).toBe(
      `${PRESIDENTIAL_HATVP_DECLARATIONS_PATH}#alice-martin`
    );
    expect(candidatesDeclarationsHref(["bruno-zola"], candidates)).toBeNull();
    expect(candidatesDeclarationsHref([], candidates)).toBeNull();
  });
});
