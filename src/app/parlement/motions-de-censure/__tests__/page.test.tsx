import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/data/motions-de-censure", () => ({
  getMotionsDeCensure: async () => ({ total: 0, adopted: 0, legislatures: [] }),
}));
import Page from "../page";

describe("motions de censure, repère 49.3", () => {
  it("server-renders a link to the existing editorial guide", async () => {
    render(await Page());
    expect(
      screen.getByRole("link", { name: "Comprendre le 49.3 et son lien avec la motion de censure" })
    ).toHaveAttribute("href", "/elections/presidentielle-2027/reperes/article-49-3");
  });
});
