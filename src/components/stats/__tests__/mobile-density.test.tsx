import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GroupDynamics } from "../GroupDynamics";
import { JudicialSection } from "../JudicialSection";
import { LegislativeSection } from "../LegislativeSection";
import { MethodologyDisclaimer } from "../MethodologyDisclaimer";
import { ParticipationSection } from "../ParticipationSection";
import { KpiGrid, KpiTile } from "../KpiGrid";
import type { GroupDynamicsStats, KeyVote, LegislativeStatsResult } from "@/services/vote-stats";

function keyVote(n: number): KeyVote {
  return {
    id: `v${n}`,
    slug: `vote-${n}`,
    title: `Vote numéro ${n}`,
    votingDate: "2026-01-15",
    theme: "ECONOMIE_BUDGET",
    themeLabel: "Économie et budget",
    themeIcon: "",
    votesFor: 240,
    votesAgainst: 238,
    votesAbstain: 12,
    result: "ADOPTED",
    contestationScore: 0.9,
  };
}

function legislativeStats(votes: KeyVote[]): LegislativeStatsResult {
  return {
    kpi: { scrutinsAnalyses: 1234, dossiersEnDiscussion: 56, textesAdoptes: 78 },
    themesAN: [],
    themesSENAT: [],
    pipeline: [],
    keyVotesAN: votes,
    keyVotesSENAT: [],
  };
}

function senateGroup(): GroupDynamicsStats {
  return {
    groupId: "g1",
    groupCode: "RDPI",
    groupName: "Rassemblement des démocrates",
    groupColor: "#ffcc00",
    groupSlug: "rdpi",
    chamber: "SENAT",
    cohesionPct: 90,
    governmentAlignmentPct: 100,
    averageParticipationPct: null,
  };
}

describe("pages statistiques, accès rapide au contenu", () => {
  it("garde les chiffres clés sur une ligne à toutes les largeurs", () => {
    const { container } = render(
      <KpiGrid columns={3}>
        <KpiTile value="12" label="Un" />
        <KpiTile value="34" label="Deux" />
        <KpiTile value="56" label="Trois" />
      </KpiGrid>
    );
    const grid = container.firstElementChild!;
    expect(grid.className).toContain("grid-cols-3");
    expect(grid.className).not.toMatch(/(^|\s)grid-cols-1(\s|$)/);
  });

  it("replie les votes marquants au-delà des premiers sans les sortir du HTML", () => {
    const { container } = render(
      <LegislativeSection
        stats={legislativeStats([1, 2, 3, 4, 5].map(keyVote))}
        dynamicsAN={[]}
        dynamicsSENAT={[]}
      />
    );
    const folded = container.querySelector("details");
    expect(folded).not.toBeNull();
    expect(folded!.open).toBe(false);
    expect(folded!.querySelector("summary")?.textContent).toBe("Afficher les 2 autres votes");
    expect(folded!.querySelectorAll('a[href^="/parlement/votes/"]')).toHaveLength(2);
    expect(container.querySelectorAll('a[href^="/parlement/votes/vote-"]')).toHaveLength(5);
  });

  it("ne replie rien quand les votes marquants tiennent avant le pli", () => {
    const { container } = render(
      <LegislativeSection
        stats={legislativeStats([1, 2, 3].map(keyVote))}
        dynamicsAN={[]}
        dynamicsSENAT={[]}
      />
    );
    expect(container.querySelector("details")).toBeNull();
  });

  it("dit pourquoi l'Assemblée n'a pas de chiffres au lieu d'un cadre vide", () => {
    render(<GroupDynamics dynamicsAN={[]} dynamicsSENAT={[senateGroup()]} />);
    expect(screen.getByText(/en cours de recalcul/)).toBeInTheDocument();
    expect(screen.queryByText("Aucune donnée disponible")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Concordance des votes - Sénat" })).toBeInTheDocument();
  });

  it("replie les catégories de probité au-delà des trois premières", () => {
    const categories = ["CORRUPTION", "FAVORITISME", "EMPLOI_FICTIF", "TRAFIC_INFLUENCE"] as const;
    const { container } = render(
      <JudicialSection
        maturityCounts={{
          CONDAMNATION: 1,
          PROCEDURE_VALIDEE: 1,
          ENQUETE: 0,
          INSTRUCTION_CLOSE: 0,
          CLOSE_SANS_CONDAMNATION: 0,
        }}
        uniqueCondamnes={1}
        uniqueMisEnCause={1}
        byStatus={[]}
        byCategory={[]}
        critiqueByCategory={categories.map((category, i) => ({
          category,
          label: `Catégorie ${i + 1}`,
          total: 4 - i,
          parties: [{ name: "Parti test", count: 1, color: null, slug: "parti-test" }],
        }))}
        hemicycleGroups={[]}
        victimStats={{ totalAffairs: 0, totalPoliticians: 0, ongoingProcedures: 0 }}
      />
    );
    const folded = container.querySelector("details");
    expect(folded?.querySelector("summary")?.textContent).toBe("Afficher la catégorie suivante");
    expect(folded?.textContent).toContain("Catégorie 4");
    expect(folded?.textContent).not.toContain("Catégorie 3");
    expect(screen.getByText("1 procédure validée par un juge")).toBeInTheDocument();
  });

  it("sert le détail de méthode dans le HTML, replié", () => {
    const { container } = render(
      <MethodologyDisclaimer details={<p>Détail de méthode</p>}>Résumé</MethodologyDisclaimer>
    );
    const folded = container.querySelector("details");
    expect(folded?.open).toBe(false);
    expect(folded?.textContent).toContain("Détail de méthode");
  });

  it("place la note de lecture de la participation après les chiffres", () => {
    const { container } = render(
      <ParticipationSection
        groupDissidenceAN={[{ groupCode: "RN", avgDissidenceRate: 1.4, groupColor: null } as never]}
        groupDissidenceSENAT={[]}
      />
    );
    const text = container.textContent ?? "";
    expect(text.indexOf("Dissidence")).toBeGreaterThan(-1);
    expect(text.indexOf("Dissidence")).toBeLessThan(
      text.indexOf("Comprendre la participation parlementaire")
    );
    expect(text).toContain("Commissions : travail de fond");
  });
});
