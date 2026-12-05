import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BudgetEffectQueueItem } from "../_data/budget-effects-query";

const approveBatch = vi.fn(async (_input: unknown) => ({ ok: true, approved: 2, skipped: 0 }));
const refresh = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("../actions", () => ({
  approveBudgetEffectBatchAction: (input: unknown) => approveBatch(input),
  proposeBudgetEffectAction: vi.fn(async () => ({ ok: true })),
  reviewBudgetEffectAction: vi.fn(async () => ({ ok: true })),
  removeBudgetEffectAction: vi.fn(async () => ({ ok: true })),
}));

function item(index: number, effect: BudgetEffectQueueItem["effect"]): BudgetEffectQueueItem {
  return {
    measureId: `m-${index}`,
    revisionId: `rev-${index}`,
    candidateName: "Alice Martin",
    text: `Investir ${index + 1} milliards d'euros par an.`,
    amounts: [{ text: `${index + 1} milliards d'euros`, euros: (index + 1) * 1e9 }],
    effect,
  };
}

const suggestion = (concordant: boolean): BudgetEffectQueueItem["effect"] => ({
  nature: "DEPENSE_NOUVELLE",
  amountEuros: 1_000_000_000,
  period: "PAR_AN",
  status: "SUGGESTED",
  concordant,
  proposedAt: "2027-01-10T08:00:00.000Z",
});

describe("relecture par lot des effets budgétaires", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("coche d'avance les propositions concordantes et elles seules", async () => {
    const { BudgetEffectReviewList } = await import("./BudgetEffectReviewList");
    render(
      <BudgetEffectReviewList
        items={[item(0, suggestion(true)), item(1, suggestion(false)), item(2, null)]}
      />
    );

    const boxes = screen.getAllByRole("checkbox");
    // The measure without a proposal has nothing to validate as it stands.
    expect(boxes).toHaveLength(2);
    expect(boxes[0]).toBeChecked();
    expect(boxes[1]).not.toBeChecked();
    expect(boxes[0]!.closest("label")).toHaveTextContent("Dépense annoncée, 1 Md€, par an");
    expect(screen.getByText(/Pas de concordance/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Valider la proposition cochée" })).toBeEnabled();
  });

  it("n'envoie que les identifiants cochés, jamais de valeurs", async () => {
    const { BudgetEffectReviewList } = await import("./BudgetEffectReviewList");
    render(
      <BudgetEffectReviewList items={[item(0, suggestion(true)), item(1, suggestion(false))]} />
    );

    fireEvent.click(screen.getAllByRole("checkbox")[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Valider les 2 propositions cochées" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(approveBatch).toHaveBeenCalledWith({
      suggestions: [
        { revisionId: "rev-0", proposedAt: "2027-01-10T08:00:00.000Z" },
        { revisionId: "rev-1", proposedAt: "2027-01-10T08:00:00.000Z" },
      ],
    });
    expect(screen.getByRole("status")).toHaveTextContent("2 validées.");
  });

  it("coche d'avance les propositions qui arrivent après une validation", async () => {
    const { BudgetEffectReviewList } = await import("./BudgetEffectReviewList");
    const { rerender } = render(<BudgetEffectReviewList items={[item(0, suggestion(true))]} />);

    rerender(
      <BudgetEffectReviewList items={[item(5, suggestion(true)), item(6, suggestion(false))]} />
    );

    const boxes = screen.getAllByRole("checkbox");
    expect(boxes[0]).toBeChecked();
    expect(boxes[1]).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Valider la proposition cochée" })).toBeEnabled();
  });

  it("n'offre pas de lot sur des étiquettes déjà validées", async () => {
    const { BudgetEffectReviewList } = await import("./BudgetEffectReviewList");
    render(
      <BudgetEffectReviewList items={[item(0, { ...suggestion(true)!, status: "APPROVED" })]} />
    );

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /cochée/ })).not.toBeInTheDocument();
  });
});
