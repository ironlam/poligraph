import { vi } from "vitest";

// Setup of the node project (`*.test.ts`): the mocks every test may reach, without the DOM
// libraries of `setup.tsx`, whose import alone costs about a second per test file.
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/",
}));
