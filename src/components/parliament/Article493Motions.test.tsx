import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ motions: vi.fn() }));
vi.mock("@/lib/data/motions-de-censure", () => ({ getArticle493Motions: mocks.motions }));
import { Article493Motions } from "./Article493Motions";
it("renders sourced counts, results and vote links in server HTML", async () => {
  mocks.motions.mockResolvedValue({
    total: 57,
    after493: 39,
    adopted: 1,
    firstDate: new Date("2022-07-01"),
    lastDate: new Date("2026-12-01"),
    latest: [
      {
        slug: "vote-test",
        title: "Une motion",
        votingDate: new Date("2026-12-01"),
        result: "REJECTED",
      },
    ],
  });
  render(await Article493Motions());
  expect(screen.getByText(/57 motions/)).toBeInTheDocument();
  expect(screen.getByText(/Rejetée/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Une motion" })).toHaveAttribute(
    "href",
    "/parlement/votes/vote-test"
  );
  expect(screen.getByRole("link", { name: /Source : Assemblée/ })).toHaveAttribute(
    "rel",
    "noopener noreferrer"
  );
});
it("does not claim zero motions when the corpus has no dated motion", async () => {
  mocks.motions.mockResolvedValue({ firstDate: null, lastDate: null });
  expect(await Article493Motions()).toBeNull();
});
