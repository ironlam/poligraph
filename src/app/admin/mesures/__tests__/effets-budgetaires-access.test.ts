import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The review queue shows suggestions no one has validated yet. The admin layout renders its
 * children for an anonymous visitor (the login page goes through it), so the page checks the
 * session itself, before any read.
 */

const redirectMock = vi.fn((path: string) => {
  throw new Error(`REDIRECT:${path}`);
});
const isAuthenticatedMock = vi.fn<() => Promise<boolean>>();
const queryBudgetEffectQueueMock = vi.fn(async (_view?: unknown) => ({
  items: [],
  pendingCount: 0,
  approvedCount: 0,
  truncated: false,
}));

vi.mock("next/navigation", () => ({ redirect: (path: string) => redirectMock(path) }));
vi.mock("@/lib/auth", () => ({ isAuthenticated: () => isAuthenticatedMock() }));
vi.mock("../_data/budget-effects-query", () => ({
  queryBudgetEffectQueue: (view: unknown) => queryBudgetEffectQueueMock(view),
  BUDGET_EFFECT_QUEUE_PAGE_SIZE: 40,
}));
vi.mock("../actions", () => ({
  proposeBudgetEffectAction: vi.fn(async () => ({ ok: true })),
  reviewBudgetEffectAction: vi.fn(async () => ({ ok: true })),
  removeBudgetEffectAction: vi.fn(async () => ({ ok: true })),
}));

describe("accès à la relecture des effets budgétaires", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirige vers la connexion sans session, avant toute lecture", async () => {
    isAuthenticatedMock.mockResolvedValue(false);
    const { default: Page } = await import("../effets-budgetaires/page");

    await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "REDIRECT:/admin/login"
    );
    expect(queryBudgetEffectQueueMock).not.toHaveBeenCalled();
  });

  it("ouvre la vue à relire par défaut et la vue validée sur demande", async () => {
    isAuthenticatedMock.mockResolvedValue(true);
    const { default: Page } = await import("../effets-budgetaires/page");

    await Page({ searchParams: Promise.resolve({}) });
    await Page({ searchParams: Promise.resolve({ vue: "validees" }) });
    await Page({ searchParams: Promise.resolve({ vue: "n-importe-quoi" }) });

    expect(queryBudgetEffectQueueMock.mock.calls.map(([view]) => view)).toEqual([
      "a-relire",
      "validees",
      "a-relire",
    ]);
  });

  it("reste hors des index", async () => {
    const page = await import("../effets-budgetaires/page");
    expect(page.metadata.robots).toEqual({ index: false });
  });
});
