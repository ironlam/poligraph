import { describe, expect, it } from "vitest";
import {
  confirmedDeficit,
  indexLinks,
  hasNextIndexPage,
  readPublication,
} from "../../../../scripts/budget/court-publication";
import { institutionType, noticeTopics, registerSchema } from "../court-register";
import bundled from "@/data/budget/court-register.json";

const url = "https://www.ccomptes.fr/fr/publications/commune-de-test";
const positive =
  "La chambre constate que le résultat du compte administratif de 2025 de la commune est un déficit de 180 250,28 euros.";
const html = (text: string) =>
  `<link rel="canonical" href="${url}"><h1 class="publication-title">Commune de Test</h1><div class="left-side-elements"><span class="title-hover">CRC</span><time datetime="2026-03-10"></time></div><a data-document="Avis budgétaire"></a><div class="publication-teaser-content"><div class="body-text"><p>${text}</p></div></div>`;
describe("Qualification des publications financières", () => {
  it("rapproche le texte affirmatif, le document et son exercice", () => {
    const { notice } = readPublication(html(positive), url, "2026-12-07");
    expect(notice.findings).toEqual([
      {
        type: "Déficit constaté",
        euros: 180250.28,
        detail: expect.stringContaining("2025"),
        evidence: url,
      },
    ]);
    expect(notice.body).toBe("Commune de Test");
    expect(noticeTopics(notice)).toEqual(["Budget et équilibre financier"]);
  });
  it("laisse les demandes, les absences de déficit et les montants ambigus hors du registre chiffré", () => {
    for (const paragraphs of [
      ["Le préfet estime le déficit à 130 euros."],
      [positive.replace("est un déficit", "ne présente pas un déficit")],
      [positive, positive],
    ])
      expect(confirmedDeficit(paragraphs, url)).toBeNull();
    expect(
      readPublication(html(positive).replace("Avis budgétaire", "Arrêt"), url, "2026-12-07").notice
        .findings
    ).toEqual([]);
  });
  it("ne classe pas une simple mention comme recommandation et refuse une autre page canonique", () => {
    expect(
      readPublication(html("La chambre ne recommande pas cette dépense."), url, "2026-12-07").notice
        .recommendations
    ).toEqual([]);
    expect(
      readPublication(
        html("La chambre recommande de renforcer le contrôle des pièces."),
        url,
        "2026-12-07"
      ).notice.recommendations
    ).toHaveLength(1);
    expect(() => readPublication(html("texte"), url + "-autre", "2026-12-07")).toThrow();
    expect(
      indexLinks(
        '<ul class="search-list-results"><li class="search-result"><a href="https://autre.fr/fr/publications/a">Test</a></li></ul>'
      )
    ).toEqual([]);
  });
  it("détecte une piste de relecture et la fin des archives", () => {
    const { review, notice } = readPublication(
      html("Le préjudice allégué a été écarté."),
      url,
      "2026-12-07"
    );
    expect(review).toBe(true);
    expect(notice.findings).toEqual([]);
    expect(hasNextIndexPage('<a rel="next" href="?page=4">Suivante</a>')).toBe(true);
    expect(hasNextIndexPage('<a rel="prev" href="?page=3">Précédente</a>')).toBe(false);
  });
  it("publie une édition valide avec des sources distinctes par grief", () => {
    const edition = registerSchema.parse(bundled);
    expect(new Set(edition.notices.map((r) => r.url)).size).toBe(edition.notices.length);
    const sodeal = edition.notices.find((r) => r.url.endsWith("-sodeal"))!;
    expect(new Set(sodeal.findings.map((f) => f.evidence)).size).toBe(4);
    expect(institutionType("Ministère de l’intérieur")).toBe("Services de l’État");
    expect(institutionType("Rapport sur les comptes")).toBe("Autres périmètres");
  });
});
