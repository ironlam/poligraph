import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  default: (props: Record<string, unknown>) => <img {...(props as object)} />,
}));

import { NewsletterArticles, isNewsletterStale } from "@/components/home/NewsletterArticles";
import type { NewsletterArticle } from "@/lib/data/newsletter";

const latest: NewsletterArticle = {
  title: "Budget 2027 : ce que le Conseil constitutionnel peut encore décider",
  description: "Onze recours, des mesures contestées, quatre issues possibles.",
  url: "https://poligraph.substack.com/p/budget-2027-ce-que-le-conseil-constitutionnel",
  publishedAt: "2026-12-29T23:32:00.000Z",
  imageUrl: "https://substackcdn.com/image/fetch/x.png",
};
const previous: NewsletterArticle = {
  title: "L’aventure Poligraph : ce que 2026 m’a appris",
  description: "",
  url: "https://poligraph.substack.com/p/laventure-poligraph-ce-que-2026-ma",
  publishedAt: "2026-12-24T20:09:48.000Z",
  imageUrl: null,
};
const NOW = new Date("2026-12-31T13:00:00.000Z");

describe("NewsletterArticles", () => {
  it("montre le dernier article avec son image, le précédent et le lien vers l'archive", () => {
    render(<NewsletterArticles articles={[latest, previous]} now={NOW} />);
    expect(screen.getByRole("heading", { name: "À lire" })).toBeInTheDocument();
    const main = screen.getByRole("link", { name: /Conseil constitutionnel/ });
    expect(main.getAttribute("href")).toBe(
      `${latest.url}?utm_source=poligraph.fr&utm_medium=referral&utm_campaign=accueil`
    );
    expect(main).toHaveAttribute("target", "_blank");
    expect(main).toHaveAttribute("data-umami-event", "newsletter_click");
    expect(main).toHaveAttribute("data-umami-event-position", "1");
    // Date de Paris : publié le 30 décembre à 0 h 32.
    expect(main).toHaveTextContent("Newsletter · 30 déc.");
    expect(main.querySelector("img")).not.toBeNull();
    expect(screen.getByRole("link", { name: /L’aventure Poligraph/ })).toHaveAttribute(
      "data-umami-event-position",
      "2"
    );
    expect(screen.getByRole("link", { name: /Tous les articles/ }).getAttribute("href")).toContain(
      "https://poligraph.substack.com/archive?"
    );
  });

  it("se réduit à une ligne sans image après 30 jours sans article", () => {
    const later = new Date("2027-02-05T10:00:00.000Z");
    expect(isNewsletterStale(latest, later)).toBe(true);
    const { container } = render(<NewsletterArticles articles={[latest, previous]} now={later} />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link")).toHaveTextContent("Dernier article de la newsletter");
    expect(container.querySelector("img")).toBeNull();
  });

  it("ne rend rien sans article", () => {
    const { container } = render(<NewsletterArticles articles={[]} now={NOW} />);
    expect(container).toBeEmptyDOMElement();
  });
});
