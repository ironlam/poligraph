import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { AffairContextBand } from "@/components/affairs/AffairContextBand";

const base = {
  politicianSlug: "jean-dupont",
  fullName: "Jean Dupont",
  photoUrl: null,
  blobPhotoUrl: null,
  meta: "Député du Calvados",
  affairCount: 3,
  party: null,
  involvement: "MENTIONED_ONLY" as const,
  subjectLabel: null,
  subjectKind: null,
  subjectNote: null,
  involvementNote: null,
};

describe("AffairContextBand — affichage sujet / rôle (B1 P2)", () => {
  it("sujet renseigné : deux colonnes « Visé » / « Suivi »", () => {
    render(
      <AffairContextBand
        {...base}
        subjectLabel="Lagardère News"
        subjectKind="ORGANISATION"
        subjectNote="Groupe de presse"
      />
    );
    expect(screen.getByText("Visé par la procédure")).toBeTruthy();
    expect(screen.getByText("Suivi sur cette page")).toBeTruthy();
    expect(screen.getByText("Lagardère News")).toBeTruthy();
    expect(screen.getByText(/Personne morale/)).toBeTruthy();
    expect(screen.getByText(/Non poursuivi/)).toBeTruthy();
  });

  it("sans sujet : pas de colonnes", () => {
    render(<AffairContextBand {...base} />);
    expect(screen.queryByText("Visé par la procédure")).toBeNull();
  });

  it("involvementNote : remplace la phrase de rôle générique", () => {
    render(
      <AffairContextBand {...base} involvementNote="Président de la commission d'enquête visée." />
    );
    expect(screen.getByRole("note").textContent).toContain(
      "Président de la commission d'enquête visée."
    );
  });

  it("sans involvementNote : phrase de rôle générique selon l'implication", () => {
    render(<AffairContextBand {...base} involvement="VICTIM" />);
    expect(screen.getByRole("note").textContent).toContain("figure comme victime");
  });

  it("accusé (DIRECT) : pas d'étage de rôle", () => {
    render(<AffairContextBand {...base} involvement="DIRECT" />);
    expect(screen.queryByRole("note")).toBeNull();
  });
});

// L'optimiseur d'images de Vercel répond 502 sur certaines sources (photos du
// Parlement européen). Le bandeau doit servir la copie Blob quand elle existe.
describe("AffairContextBand — photo", () => {
  it("affiche la copie Blob plutôt que la photo source", () => {
    render(
      <AffairContextBand
        {...base}
        photoUrl="https://www.europarl.europa.eu/mepphoto/131580.jpg"
        blobPhotoUrl="https://abc.public.blob.vercel-storage.com/politicians/x"
      />
    );
    // Petit avatar : la miniature de la copie Blob, servie sans l'optimiseur.
    expect(screen.getByAltText("Jean Dupont")).toHaveAttribute(
      "src",
      "https://abc.public.blob.vercel-storage.com/politicians/x.thumb-192.webp"
    );
  });
});

describe("AffairContextBand, parti de l'époque et parti actuel", () => {
  const partyAtTime = {
    name: "Ancien parti",
    shortName: "ANC",
    color: null,
    slug: "ancien-parti",
    atTime: true,
  };

  it("affiche les deux partis quand la personne a changé de parti", () => {
    render(
      <AffairContextBand
        {...base}
        involvement="DIRECT"
        party={partyAtTime}
        currentParty={{
          name: "Nouveau parti",
          shortName: "NOU",
          color: null,
          slug: "nouveau-parti",
        }}
      />
    );
    expect(screen.getByRole("link", { name: /Ancien parti \(ANC\)\s*à l'époque/ })).toHaveAttribute(
      "href",
      "/affaires/parti/ancien-parti"
    );
    // The current party points to its own page: its affairs page lists by party at the time.
    expect(
      screen.getByRole("link", { name: /Nouveau parti \(NOU\)\s*aujourd'hui/ })
    ).toHaveAttribute("href", "/partis/nouveau-parti");
    // Both chips are links: each one reaches the 44 px touch target.
    for (const name of [/Ancien parti/, /Nouveau parti/]) {
      expect(screen.getByRole("link", { name })).toHaveClass("min-h-11");
    }
  });

  it("n'affiche qu'un parti sans parti actuel distinct", () => {
    render(<AffairContextBand {...base} involvement="DIRECT" party={partyAtTime} />);
    expect(screen.queryByText("aujourd'hui")).toBeNull();
  });
});
