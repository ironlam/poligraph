import { describe, expect, it } from "vitest";
import {
  budgetEtapeExplanation,
  budgetEtapeLabel,
  classifyBudgetDossier,
  classifyBudgetScrutin,
  classifyBudgetScrutinInDossier,
  type BudgetEtape,
  type BudgetTexte,
} from "@/lib/budget/textes";

// Official titles as the two chambers published them for the 2027 budget.
const CASES: Array<[string, { texte: BudgetTexte; etape: BudgetEtape }]> = [
  [
    "la motion de rejet préalable, déposée par M. Boris Vallaud, du projet de loi de finances pour 2027 (première lecture).",
    { texte: "PLF", etape: "MOTION" },
  ],
  [
    "la première partie du projet de loi de finances pour 2027 (première lecture).",
    { texte: "PLF", etape: "PARTIE_1" },
  ],
  [
    "sur l'ensemble de la première partie du projet de loi de finances pour 2027",
    { texte: "PLF", etape: "PARTIE_1" },
  ],
  [
    "sur la motion n° I-194, présentée par M. Pascal Savoldelli et l'ensemble des membres du groupe Communiste Républicain Citoyen et Écologiste Kanaky, tendant à opposer la question préalable au projet de loi de finances pour 2027",
    { texte: "PLF", etape: "MOTION" },
  ],
  [
    "la deuxième partie du projet de loi de financement de la sécurité sociale pour 2027 (première lecture).",
    { texte: "PLFSS", etape: "PARTIE_2" },
  ],
  [
    "sur la première partie du projet de loi de financement de la sécurité sociale pour 2027",
    { texte: "PLFSS", etape: "PARTIE_1" },
  ],
  [
    "sur l'ensemble du projet de loi de financement de la sécurité sociale pour 2027",
    { texte: "PLFSS", etape: "ENSEMBLE" },
  ],
];

describe("classifyBudgetScrutin", () => {
  it.each(CASES)("classe « %s »", (title, expected) => {
    expect(classifyBudgetScrutin(title)).toEqual({ ...expected, year: 2027 });
  });

  it("lit l'année du budget dans le titre, pas dans la date du vote", () => {
    expect(
      classifyBudgetScrutin(
        "l'ensemble du projet de loi de finances pour 2026 (lecture définitive)."
      )
    ).toEqual({ texte: "PLF", year: 2026, etape: "ENSEMBLE" });
  });

  it.each([
    "sur l'article 37 du projet de loi de finances pour 2027",
    "sur l'amendement n° I-48 rectifié, présenté par Mme Christine Lavarde au nom de la commission des finances, à l'article 37 du projet de loi de finances pour 2027",
    "sur les crédits de la mission « Justice » figurant à l'état B du projet de loi de finances pour 2027",
    "l'ensemble du projet de loi de finances rectificative pour 2026 (première lecture).",
    "l'ensemble du projet de loi de finances de fin de gestion pour 2026 (première lecture).",
    "l'ensemble du projet de loi relatif à la résilience des infrastructures critiques (première lecture).",
  ])("écarte « %s »", (title) => {
    expect(classifyBudgetScrutin(title)).toBeNull();
  });
});

describe("libellés des étapes", () => {
  it("ne numérote pas les parties de la même façon pour les deux textes", () => {
    expect(budgetEtapeLabel({ texte: "PLF", etape: "PARTIE_1" })).toBe(
      "Première partie : les recettes"
    );
    expect(budgetEtapeLabel({ texte: "PLFSS", etape: "PARTIE_2" })).toBe(
      "Deuxième partie : les recettes"
    );
    expect(budgetEtapeLabel({ texte: "PLFSS", etape: "PARTIE_1" })).toBe(
      "Première partie : l'année en cours"
    );
  });

  it("explique la procédure sans tiret long ni jugement", () => {
    const textes: BudgetTexte[] = ["PLF", "PLFSS"];
    const etapes: BudgetEtape[] = ["MOTION", "PARTIE_1", "PARTIE_2", "PARTIE_3", "ENSEMBLE"];
    for (const texte of textes) {
      for (const etape of etapes) {
        const text = budgetEtapeExplanation({ texte, etape });
        expect(text.length).toBeGreaterThan(20);
        expect(text).not.toMatch(/[—–]/);
      }
    }
  });
});

describe("classifyBudgetDossier", () => {
  it("reconnaît les deux textes budgétaires de l'année à leur intitulé officiel", () => {
    expect(classifyBudgetDossier("Projet de loi de finances pour 2027")).toEqual({
      texte: "PLF",
      year: 2027,
    });
    expect(
      classifyBudgetDossier("Projet de loi de financement de la sécurité sociale pour 2027")
    ).toEqual({ texte: "PLFSS", year: 2027 });
  });

  it("écarte les lois de finances rectificatives et les autres dossiers", () => {
    expect(classifyBudgetDossier("Projet de loi de finances rectificative pour 2026")).toBeNull();
    expect(classifyBudgetDossier("Projet de loi relatif à la résilience des finances")).toBeNull();
  });
});

describe("classifyBudgetScrutinInDossier", () => {
  const MOTION =
    "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par Mme Mathilde Panot et 70 membres.";

  it("lit le texte d'une motion de censure du 49.3 dans son dossier", () => {
    expect(classifyBudgetScrutinInDossier(MOTION, "Projet de loi de finances pour 2027")).toEqual({
      texte: "PLF",
      year: 2027,
      etape: "CENSURE_49_3",
    });
  });

  it("ne range ni une motion du 49.2 ni un amendement d'après leur dossier", () => {
    const dossier = "Projet de loi de finances pour 2027";
    expect(
      classifyBudgetScrutinInDossier(
        "la motion de censure déposée en application de l'article 49, alinéa 2, de la Constitution par Mme Marine Le Pen.",
        dossier
      )
    ).toBeNull();
    expect(
      classifyBudgetScrutinInDossier("l'amendement n° 12 de M. Dupont à l'article 3.", dossier)
    ).toBeNull();
    expect(classifyBudgetScrutinInDossier(MOTION, null)).toBeNull();
  });

  it("donne à l'étape un libellé et une explication propres, distincts de la motion de procédure", () => {
    const kind = { texte: "PLF", etape: "CENSURE_49_3" } as const;
    expect(budgetEtapeLabel(kind)).toBe("Motion de censure (49.3)");
    expect(budgetEtapeExplanation(kind)).toMatch(/considéré comme adopté sans vote/);
    expect(budgetEtapeExplanation(kind)).toMatch(/majorité absolue des membres/);
    expect(budgetEtapeExplanation(kind)).not.toBe(
      budgetEtapeExplanation({ texte: "PLF", etape: "MOTION" })
    );
  });
});
