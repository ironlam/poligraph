import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { AffairCaseSection, type AffairCaseMember } from "../AffairCaseSection";

// « Dans le même dossier » (#1479, lot 3). Pas de culpabilité par association : la
// section donne l'implication de chacun, jamais le statut d'une autre fiche.

const member = (id: string, name: string, involvement: AffairCaseMember["involvement"]) => ({
  id,
  slug: `${id}-slug`,
  title: `Affaire de ${name}`,
  involvement,
  politician: { fullName: name },
});

describe("AffairCaseSection", () => {
  it("cite les autres fiches avec leur implication, sans la fiche courante", () => {
    render(
      <AffairCaseSection
        slug="dossier-test"
        title="Financement libyen de la campagne présidentielle de 2007"
        currentAffairId="a"
        members={[member("a", "Personne A", "DIRECT"), member("b", "Personne B", "DIRECT")]}
      />
    );
    expect(screen.getByRole("heading", { name: "Dans le même dossier" })).toBeInTheDocument();
    expect(screen.queryByText("Personne A")).toBeNull();
    const link = screen.getByRole("link", { name: /Personne B/ });
    expect(link).toHaveAttribute("href", "/affaires/b-slug");
    expect(link).toHaveTextContent("Affaire de Personne B");
    expect(link).toHaveTextContent("Mis en cause");
  });

  it("ne rend rien quand la fiche courante est la seule publiée du dossier", () => {
    const { container } = render(
      <AffairCaseSection
        slug="dossier-test"
        title="Dossier"
        currentAffairId="a"
        members={[member("a", "A", "DIRECT")]}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("dit l'implication propre à chaque personne", () => {
    render(
      <AffairCaseSection
        slug="dossier-test"
        title="Dossier"
        currentAffairId="a"
        members={[member("b", "Personne B", "VICTIM")]}
      />
    );
    expect(screen.getByRole("listitem")).toHaveTextContent("Victime");
    expect(screen.queryByText("Mis en cause")).toBeNull();
  });
});

describe("AffairCaseSection public dossier links", () => {
  it("links the public overview when two fiches are published", () => {
    render(
      <AffairCaseSection
        slug="dossier-test"
        title="Titre du dossier"
        currentAffairId="a"
        members={[member("a", "A", "DIRECT"), member("b", "B", "DIRECT")]}
      />
    );
    expect(screen.getByRole("link", { name: "Titre du dossier" })).toHaveAttribute(
      "href",
      "/affaires/dossiers/dossier-test"
    );
    expect(screen.getByRole("link", { name: "Voir le dossier (2 fiches)" })).toHaveAttribute(
      "href",
      "/affaires/dossiers/dossier-test"
    );
  });
  it("never links an unavailable single-fiche dossier", () => {
    render(
      <AffairCaseSection
        slug="hidden"
        title="Titre du dossier"
        currentAffairId="a"
        members={[member("b", "B", "VICTIM")]}
      />
    );
    expect(screen.queryByRole("link", { name: "Titre du dossier" })).toBeNull();
  });
});
