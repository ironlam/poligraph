import { describe, expect, it } from "vitest";
import { BUDGET_OFFICIAL_ADOPTIONS } from "@/config/budget-adoptions";
import type { BudgetDecision, BudgetTexteData } from "@/lib/data/budget";
import { adoptedWithoutVoteOn, adoptionStatus } from "../page-text";

// The real announcements, not a double: the social security bill for 2027 was adopted after the
// rejection of two censure motions on 2026-12-18, scrutins n° 10503 and n° 10504.
const ENGAGEMENT =
  "Engagement de la responsabilité du Gouvernement sur le vote en lecture définitive du projet de loi de financement  de la sécurité sociale pour 2027";

function motion(numero: number, votesFor: number): BudgetDecision {
  return {
    id: `scrutin-${numero}`,
    slug: `scrutin-${numero}`,
    title:
      "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution",
    texte: "PLFSS",
    etape: "CENSURE_49_3",
    chamber: "AN",
    votingDate: new Date("2026-12-18T12:00:00Z"),
    result: "REJECTED",
    votesFor,
    votesAgainst: 0,
    votesAbstain: 0,
    sourceUrl: `https://www.assemblee-nationale.fr/dyn/17/scrutins/${numero}`,
    engagementTitle: ENGAGEMENT,
  };
}

function plfss(decisions: BudgetDecision[]): BudgetTexteData {
  return {
    texte: "PLFSS",
    dossier: { slug: "plfss-2027", title: "PLFSS 2027", status: "EN_COURS" },
    decisions,
  };
}

describe("adoption du PLFSS 2027, annonce de l'Assemblée et scrutins en base", () => {
  it("ne conclut rien quand le scrutin 10503 est en base et le 10504 absent", () => {
    const texte = plfss([motion(10503, 119)]);
    expect(adoptedWithoutVoteOn(texte, 2027)).toBeNull();
    expect(adoptionStatus(texte, 2027)).toBeNull();
  });

  it("conclut à l'adoption quand les deux motions annoncées sont en base et rejetées", () => {
    const texte = plfss([motion(10503, 119), motion(10504, 149)]);
    expect(adoptedWithoutVoteOn(texte, 2027)).toEqual(new Date("2026-12-18T12:00:00Z"));
    expect(adoptionStatus(texte, 2027)).toMatch(/après le rejet des 2 motions de censure/);
  });

  it("tient une annonce distincte par texte, chacune avec sa source", () => {
    const year = BUDGET_OFFICIAL_ADOPTIONS.filter((a) => a.year === 2027);
    expect(year.map((a) => a.texte).sort()).toEqual(["PLF", "PLFSS"]);
    expect(new Set(year.map((a) => a.source.url)).size).toBe(2);
    for (const a of year) {
      expect(a.source.url).toMatch(/^https:\/\/www\.assemblee-nationale\.fr\//);
    }
  });
});
