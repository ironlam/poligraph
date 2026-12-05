import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";

const getExplainedShowcase = vi.hoisted(() => vi.fn());
vi.mock("@/lib/data/scrutins", () => ({ getExplainedShowcase }));

import { ExplainedVotesModule } from "@/components/parlement/ExplainedVotesModule";

function vote(n: number) {
  return {
    id: `id-${n}`,
    externalId: `VTANR5L17V${n}`,
    slug: `vote-${n}`,
    title: `Vote numéro ${n}`,
    votingDate: new Date("2026-11-19"),
    legislature: 17,
    chamber: "AN",
    votesFor: 100,
    votesAgainst: 90,
    votesAbstain: 3,
    result: "ADOPTED",
    theme: null,
    type: null,
    dossierLegislatif: null,
    policyTitle: null,
  };
}

describe("ExplainedVotesModule", () => {
  beforeEach(() => {
    getExplainedShowcase.mockReset();
  });

  it("renders nothing when the pool is empty", async () => {
    getExplainedShowcase.mockResolvedValue([]);
    const ui = await ExplainedVotesModule({});
    expect(ui).toBeNull();
  });

  it("replie les votes au-delà des quatre premiers sans les sortir du HTML", async () => {
    getExplainedShowcase.mockResolvedValue([1, 2, 3, 4, 5, 6, 7, 8].map(vote));
    const { container } = render((await ExplainedVotesModule({}))!);

    const folded = container.querySelector("details");
    expect(folded?.open).toBe(false);
    expect(folded?.querySelector("summary")?.textContent).toBe(
      "Afficher les 4 autres votes expliqués"
    );
    expect(folded?.querySelectorAll('a[href^="/parlement/votes/vote-"]')).toHaveLength(4);
    expect(container.querySelectorAll('a[href^="/parlement/votes/vote-"]')).toHaveLength(8);
  });

  it("ne replie rien quand tout tient avant le pli", async () => {
    getExplainedShowcase.mockResolvedValue([1, 2, 3].map(vote));
    const { container } = render((await ExplainedVotesModule({}))!);
    expect(container.querySelector("details")).toBeNull();
  });
});
