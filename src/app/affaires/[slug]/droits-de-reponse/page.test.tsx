import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getAffair, getReplies, notFound, permanentRedirect } = vi.hoisted(() => ({
  getAffair: vi.fn(),
  getReplies: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NOT_FOUND");
  }),
  permanentRedirect: vi.fn(() => {
    throw new Error("REDIRECT");
  }),
}));

vi.mock("@/lib/data/affair-replies", () => ({
  getPublicAffairForReplies: getAffair,
  getPublishedAffairReplies: getReplies,
}));
vi.mock("next/navigation", () => ({ notFound, permanentRedirect }));

import AffairRepliesPage, { metadata } from "./page";

const page = (slug: string) => AffairRepliesPage({ params: Promise.resolve({ slug }) });
const affair = { id: "affair-1", slug: "affaire-fictive", title: "Affaire fictive" };

beforeEach(() => {
  getAffair.mockReset();
  getReplies.mockReset();
  notFound.mockClear();
  permanentRedirect.mockClear();
});

describe("page publique des droits de réponse", () => {
  it("affiche une réponse signée et datée sur une page noindex, avec un lien retour", async () => {
    getAffair.mockResolvedValue(affair);
    getReplies.mockResolvedValue([
      {
        id: "reply-1",
        author: "Auteur fictif",
        text: "Exemple de réponse.",
        publishedAt: new Date("2026-12-01T12:00:00Z"),
      },
    ]);

    render(await page(affair.slug));

    expect(metadata.robots).toEqual({ index: false, follow: true });
    expect(screen.getByRole("heading", { name: "Droit de réponse" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Auteur fictif" })).toBeVisible();
    expect(screen.getByText("Exemple de réponse.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Retour à la fiche de l’affaire" })).toHaveAttribute(
      "href",
      "/affaires/affaire-fictive"
    );
  });

  it("renvoie une 404 pour une affaire non publique ou sans réponse publiée", async () => {
    getAffair.mockResolvedValueOnce(null);
    await expect(page("affaire-privee")).rejects.toThrow("NOT_FOUND");
    expect(getReplies).not.toHaveBeenCalled();

    getAffair.mockResolvedValueOnce(affair);
    getReplies.mockResolvedValueOnce([]);
    await expect(page(affair.slug)).rejects.toThrow("NOT_FOUND");
  });

  it("redirige un ancien slug vers la page des réponses, pas vers la fiche", async () => {
    getAffair.mockResolvedValue(affair);
    await expect(page("ancien-slug")).rejects.toThrow("REDIRECT");
    expect(permanentRedirect).toHaveBeenCalledWith("/affaires/affaire-fictive/droits-de-reponse");
  });
});
