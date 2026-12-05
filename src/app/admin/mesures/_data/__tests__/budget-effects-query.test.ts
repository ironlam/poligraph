import { beforeEach, describe, expect, it, vi } from "vitest";

const findMeasures = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ db: { measure: { findMany: findMeasures } } }));
vi.mock("@/lib/measures/budget-effects", () => ({
  BUDGET_EFFECT_METHOD_CONCORDANT: "AI_DOUBLE_CHECKED",
}));

function row(
  index: number,
  status: "APPROVED" | "SUGGESTED" | null,
  text?: string,
  method = "AI_ASSISTED"
) {
  return {
    id: `m-${index}`,
    candidacy: { candidateName: "Alice Martin" },
    publishedRevision: {
      id: `rev-${index}`,
      text: text ?? `Investir ${index + 1} milliards d'euros.`,
      budgetEffect:
        status === null
          ? null
          : {
              nature: "DEPENSE_NOUVELLE",
              amountEuros: BigInt(1_000_000_000),
              period: "PAR_AN",
              status,
              method,
              proposedAt: new Date("2027-01-10T08:00:00.000Z"),
            },
    },
  };
}

describe("file de relecture des effets budgétaires", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("écarte un texte qui nomme la monnaie sans citer de montant", async () => {
    findMeasures.mockResolvedValue([row(0, null), row(1, null, "Sortir la France de l'euro.")]);
    const { queryBudgetEffectQueue } = await import("../budget-effects-query");

    const queue = await queryBudgetEffectQueue("a-relire");

    expect(queue.items.map((item) => item.measureId)).toEqual(["m-0"]);
    expect(queue.items[0]?.amounts).toEqual([
      { text: "1 milliards d'euros", euros: 1_000_000_000 },
    ]);
    expect(queue.pendingCount).toBe(1);
  });

  it("sépare les étiquettes validées de celles qui attendent une décision", async () => {
    findMeasures.mockResolvedValue([row(0, null), row(1, "SUGGESTED"), row(2, "APPROVED")]);
    const { queryBudgetEffectQueue } = await import("../budget-effects-query");

    const pending = await queryBudgetEffectQueue("a-relire");
    const approved = await queryBudgetEffectQueue("validees");

    // The suggestion comes before the measure that has no proposal yet.
    expect(pending.items.map((item) => item.measureId)).toEqual(["m-1", "m-0"]);
    expect(approved.items.map((item) => item.measureId)).toEqual(["m-2"]);
    // A number, not a BigInt: the item crosses to a client component.
    expect(approved.items[0]?.effect?.amountEuros).toBe(1_000_000_000);
    expect(pending).toMatchObject({ pendingCount: 2, approvedCount: 1 });
  });

  it("présente d’abord les propositions concordantes, puis les autres, puis les mesures sans proposition", async () => {
    findMeasures.mockResolvedValue([
      row(0, null),
      row(1, "SUGGESTED"),
      row(2, "SUGGESTED", undefined, "AI_DOUBLE_CHECKED"),
      row(3, "SUGGESTED", undefined, "AI_DOUBLE_CHECKED"),
    ]);
    const { queryBudgetEffectQueue } = await import("../budget-effects-query");

    const queue = await queryBudgetEffectQueue("a-relire");

    expect(queue.items.map((item) => item.measureId)).toEqual(["m-2", "m-3", "m-1", "m-0"]);
    expect(queue.items.map((item) => item.effect?.concordant ?? null)).toEqual([
      true,
      true,
      false,
      null,
    ]);
  });

  it("donne accès aux étiquettes validées au-delà de la première page", async () => {
    findMeasures.mockResolvedValue(
      Array.from({ length: 95 }, (_, index) => row(index, "APPROVED"))
    );
    const { queryBudgetEffectQueue, BUDGET_EFFECT_QUEUE_PAGE_SIZE } =
      await import("../budget-effects-query");

    const last = await queryBudgetEffectQueue("validees", 3);
    expect(last).toMatchObject({ page: 3, pageCount: 3 });
    expect(last.items).toHaveLength(95 - 2 * BUDGET_EFFECT_QUEUE_PAGE_SIZE);
    expect(last.items[0]?.measureId).toBe(`m-${2 * BUDGET_EFFECT_QUEUE_PAGE_SIZE}`);

    // An out-of-range page falls back inside the list instead of showing an empty screen.
    expect((await queryBudgetEffectQueue("validees", 99)).page).toBe(3);
    expect((await queryBudgetEffectQueue("validees", -4)).page).toBe(1);
  });
});
