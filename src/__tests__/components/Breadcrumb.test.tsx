import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { BreadcrumbJsonLd } from "@/components/seo/JsonLd";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

vi.mock("next/link", () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  default: ({ children, href, ...props }: any) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

describe("Breadcrumb", () => {
  it("renders Accueil as first item automatically", () => {
    render(<Breadcrumb items={[{ label: "Politiques" }]} />);
    const nav = screen.getByLabelText("Fil d'Ariane");
    expect(nav).toBeDefined();
    const links = nav.querySelectorAll("a");
    expect(links[0]?.textContent).toBe("Accueil");
    expect(links[0]?.getAttribute("href")).toBe("/");
  });

  it("renders last item without link and with aria-current", () => {
    render(
      <Breadcrumb
        items={[{ label: "Politiques", href: "/politiques" }, { label: "Marine Le Pen" }]}
      />
    );
    const current = screen.getByText("Marine Le Pen");
    expect(current.getAttribute("aria-current")).toBe("page");
    expect(current.tagName).not.toBe("A");
  });

  it("renders intermediate items as links", () => {
    render(
      <Breadcrumb
        items={[
          { label: "Politiques", href: "/politiques" },
          { label: "Marine Le Pen", href: "/politiques/marine-le-pen" },
          { label: "Votes" },
        ]}
      />
    );
    const links = screen.getByLabelText("Fil d'Ariane").querySelectorAll("a");
    // Accueil + Politiques + Marine Le Pen = 3 links
    expect(links.length).toBe(3);
    expect(links[1]?.getAttribute("href")).toBe("/politiques");
    expect(links[2]?.getAttribute("href")).toBe("/politiques/marine-le-pen");
  });

  it("renders single item as current page (listing page)", () => {
    render(<Breadcrumb items={[{ label: "Statistiques" }]} />);
    const current = screen.getByText("Statistiques");
    expect(current.getAttribute("aria-current")).toBe("page");
    const links = screen.getByLabelText("Fil d'Ariane").querySelectorAll("a");
    expect(links.length).toBe(1); // only Accueil
  });

  it("renders JSON-LD structured data", () => {
    const { container } = render(
      <Breadcrumb
        items={[{ label: "Politiques", href: "/politiques" }, { label: "Marine Le Pen" }]}
      />
    );
    const script = container.querySelector('script[type="application/ld+json"]');
    expect(script).toBeDefined();
    const jsonLd = JSON.parse(script!.textContent!);
    expect(jsonLd["@type"]).toBe("BreadcrumbList");
    expect(jsonLd.itemListElement).toHaveLength(3); // Accueil + Politiques + Marine Le Pen
    expect(jsonLd.itemListElement[0].name).toBe("Accueil");
    expect(jsonLd.itemListElement[1].name).toBe("Politiques");
    expect(jsonLd.itemListElement[2].name).toBe("Marine Le Pen");
  });

  it("omet l'URL de la page courante et réserve la racine à Accueil", () => {
    const { container } = render(
      <Breadcrumb items={[{ label: "Section", href: "/section" }, { label: "Page" }]} />
    );
    const script = container.querySelector('script[type="application/ld+json"]');
    const jsonLd = JSON.parse(script!.textContent!);
    expect(jsonLd.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Accueil", item: "https://poligraph.fr/" },
      { "@type": "ListItem", position: 2, name: "Section", item: "https://poligraph.fr/section" },
      { "@type": "ListItem", position: 3, name: "Page" },
    ]);
    expect(jsonLd.itemListElement[2]).not.toHaveProperty("item");
    for (const item of jsonLd.itemListElement.slice(1)) {
      expect(["https://poligraph.fr", "https://poligraph.fr/"]).not.toContain(item.item);
    }
  });

  it("conserve une URL explicite sur la dernière étape", () => {
    const { container } = render(<Breadcrumb items={[{ label: "Section", href: "/section" }]} />);
    const jsonLd = JSON.parse(
      container.querySelector('script[type="application/ld+json"]')!.textContent!
    );
    expect(jsonLd.itemListElement[1].item).toBe("https://poligraph.fr/section");
  });

  it("n'émet pas item pour une URL vide dans BreadcrumbJsonLd", () => {
    const { container } = render(
      <BreadcrumbJsonLd
        items={[
          { name: "Section", url: "https://poligraph.fr/section" },
          { name: "Page", url: "" },
        ]}
      />
    );
    const jsonLd = JSON.parse(
      container.querySelector('script[type="application/ld+json"]')!.textContent!
    );
    expect(jsonLd.itemListElement[1]).not.toHaveProperty("item");
  });

  it("keeps only the parent step visible below sm, every step staying in the HTML", () => {
    render(
      <Breadcrumb items={[{ label: "Partis", href: "/partis" }, { label: "Parti d'exemple" }]} />
    );
    const items = screen.getByLabelText("Fil d'Ariane").querySelectorAll("li");
    expect(items).toHaveLength(3);
    expect(items[0]?.className).toContain("max-sm:hidden");
    expect(items[1]?.className).not.toContain("max-sm:hidden");
    expect(items[2]?.className).toContain("max-sm:hidden");
    // The way back is a full-height target on a phone.
    expect(items[1]?.querySelector("a")?.className).toContain("max-sm:min-h-11");
  });
});
