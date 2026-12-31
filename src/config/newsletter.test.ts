import { describe, it, expect } from "vitest";
import { NEWSLETTER_ARTICLE_PREFIX, NEWSLETTER_PAGE_LINKS, newsletterLinkFor } from "./newsletter";

describe("newsletterLinkFor", () => {
  it("donne l'article d'une page jusqu'à sa date de fin incluse, heure de Paris", () => {
    const link = newsletterLinkFor("/comprendre/budget-et-dette", new Date("2027-02-28T22:30:00Z"));
    expect(link?.title).toContain("Conseil constitutionnel");
    expect(
      newsletterLinkFor("/comprendre/budget-et-dette", new Date("2027-02-28T23:30:00Z"))
    ).toBeNull();
  });

  it("ne donne rien pour une page sans article", () => {
    expect(newsletterLinkFor("/statistiques", new Date("2027-01-01T00:00:00Z"))).toBeNull();
  });

  it("ne relie que des articles de la newsletter, avec une date de fin valide", () => {
    for (const link of NEWSLETTER_PAGE_LINKS) {
      expect(link.url.startsWith(NEWSLETTER_ARTICLE_PREFIX)).toBe(true);
      expect(link.until).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(link.path.startsWith("/")).toBe(true);
    }
  });
});
