import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BlocRendezVous, RendezVous } from "@/lib/data/candidate-rendez-vous";

vi.mock("next/navigation", () => ({ usePathname: () => "/territoires/communes/amiens-80021" }));

import { RendezVousPublics } from "../RendezVousPublics";

const rdv = (n: number, over: Partial<RendezVous> = {}): RendezVous => ({
  id: `r${n}`,
  date: `2027-01-0${n}`,
  forme: "REUNION_PUBLIQUE",
  confirme: false,
  commune: { nom: "Amiens (Somme)", href: "/territoires/communes/amiens-80021" },
  annonceUrl: `https://exemple-campagne.fr/agenda/${n}`,
  presseUrl: null,
  candidat: { nom: `Candidate ${n}`, href: `/elections/presidentielle-2027/candidats/c-${n}` },
  ...over,
});
const bloc = (cartes: RendezVous[], suite: RendezVous[] = []): BlocRendezVous => ({
  aVenir: true,
  cartes,
  suite,
  totalAVenir: cartes.length + suite.length,
  passes: [],
});

describe("RendezVousPublics sur la page d'une commune", () => {
  it("donne la date, la forme, le lieu, le candidat et l'annonce", () => {
    render(<RendezVousPublics page="commune" rendezVous={bloc([rdv(1)])} />);
    expect(
      screen.getByRole("heading", { name: "Prochains rendez-vous publics dans la commune" })
    ).toBeInTheDocument();
    const ligne = within(screen.getByRole("listitem"));
    expect(ligne.getByText("Réunion publique")).toBeInTheDocument();
    expect(ligne.getByRole("link", { name: "Candidate 1" })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/candidats/c-1"
    );
    // The page does not link to itself.
    expect(ligne.getByText("Amiens (Somme)").closest("a")).toBeNull();
    expect(ligne.getByRole("link", { name: /^Annoncé/ })).toHaveAttribute(
      "href",
      "https://exemple-campagne.fr/agenda/1"
    );
    expect(screen.getByText(/annoncés par les campagnes sur leur site officiel/)).toBeVisible();
    expect(document.querySelector("details")).toBeNull();
  });

  it("replie la suite en gardant ses liens dans le HTML", () => {
    const presseUrl = "https://www.lemonde.fr/politique/article/x.html";
    render(
      <RendezVousPublics
        page="commune"
        rendezVous={bloc(
          [1, 2, 3, 4, 5].map((n) => rdv(n)),
          [rdv(6), rdv(7, { confirme: true, presseUrl })]
        )}
      />
    );
    expect(screen.getByText("5 sur 7 annoncés")).toBeInTheDocument();
    const repli = document.querySelector("details")!;
    expect(repli.open).toBe(false);
    expect(repli.querySelector("summary")!.textContent).toBe("Rendez-vous suivants (2)");
    const liens = [...repli.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(liens).toContain("/elections/presidentielle-2027/candidats/c-6");
    expect(liens).toContain("https://exemple-campagne.fr/agenda/6");
    expect(liens).toContain(presseUrl);
    expect(repli.textContent).toContain("Confirmé par la presse");
  });
});

describe("RendezVousPublics : liens visibles au repos", () => {
  it("souligne la commune et le candidat sans attendre le survol", () => {
    render(<RendezVousPublics page="fiche" rendezVous={bloc([rdv(1, { candidat: undefined })])} />);
    const commune = screen.getByRole("link", { name: "Amiens (Somme)" });
    expect(commune.querySelector(".link-inline")).toHaveTextContent("Amiens (Somme)");
    expect(commune.className).not.toMatch(/hover:underline/);
  });

  it("ne relie pas la commune à elle-même dans les rendez-vous passés", () => {
    const passes = { ...bloc([rdv(1)]), passes: [rdv(2)] };
    render(<RendezVousPublics page="commune" rendezVous={passes} />);
    const liste = document.querySelectorAll("details li");
    expect(liste).toHaveLength(1);
    expect([...liste[0]!.querySelectorAll("a")].map((a) => a.textContent)).not.toContain(
      "Amiens (Somme)"
    );
  });
});
