import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CANDIDATS_BLUESKY } from "@/config/candidats-bluesky";
import { OFFICIAL_SOURCE_HOSTS, PRESS_SOURCE_HOSTS } from "@/lib/affairs/events/sources";
import MethodologiePage, { metadata as indexMetadata } from "./page";
import { CANDIDACY_CONFIG, SCORE_CAPS } from "@/config/prominence";
import { GLOSSARY } from "@/config/glossary";
import PresidentialMeasuresMethodologyPage, {
  metadata as measuresMetadata,
} from "./mesures-presidentielle-2027/page";
import TerritoireDecisionsMethodologyPage, {
  metadata as territoireDecisionsMetadata,
} from "./decisions-territoires/page";
import MediaSourcesMethodologyPage, {
  metadata as mediaSourcesMetadata,
} from "./sources-medias/page";
import GovernmentProjectsMethodologyPage, {
  metadata as governmentProjectsMetadata,
} from "./soutien-projets-gouvernementaux/page";

describe("pages de méthodologie", () => {
  it("présente la méthodologie générale comme une entrée par domaine", () => {
    const { container } = render(<MethodologiePage />);

    expect(indexMetadata.title).toBe("Méthodologie de Poligraph");
    expect(screen.getByRole("link", { name: /Mesures de la présidentielle 2027/ })).toHaveAttribute(
      "href",
      "/methodologie/mesures-presidentielle-2027"
    );
    expect(screen.getByRole("link", { name: /Projets gouvernementaux/ })).toHaveAttribute(
      "href",
      "/methodologie/soutien-projets-gouvernementaux"
    );
    expect(
      screen.getByRole("heading", { name: "Candidatures à la présidentielle 2027" })
    ).toBeInTheDocument();
    expect(screen.getByText(/ne constituent pas la liste officielle/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ministère de l’Intérieur" })).toHaveAttribute(
      "target",
      "_blank"
    );
    expect(container.querySelector("#comment-nous-comptons")).toBeInTheDocument();
  });

  it("explique la règle des publications Bluesky sans citer de candidat", () => {
    render(<MethodologiePage />);

    const titre = screen.getByRole("heading", { name: "Publications des candidats sur Bluesky" });
    const texte = titre.nextElementSibling?.textContent ?? "";
    expect(texte).toMatch(/site officiel de campagne renvoie lui-même vers ce compte/);
    expect(texte).toMatch(/ne les vérifie pas/);
    expect(texte).toMatch(/le même nombre/);
    expect(texte).toMatch(/dans l'ordre du réseau/);
    for (const slug of Object.keys(CANDIDATS_BLUESKY)) {
      const nom = slug.split("-").at(-1)!;
      expect(texte.toLowerCase()).not.toContain(nom);
    }
  });

  it("documente les trois positions sans les fusionner en un score", () => {
    render(<GovernmentProjectsMethodologyPage />);

    expect(governmentProjectsMetadata.alternates?.canonical).toBe(
      "/methodologie/soutien-projets-gouvernementaux"
    );
    expect(screen.getByText(/ne sont pas fusionnées en un score/)).toBeInTheDocument();
    expect(screen.getByText(/SPS décrit une procédure/)).toBeInTheDocument();
    expect(screen.getByText(/L'abstention reste visible/)).toBeInTheDocument();
    expect(screen.getByText(/quelques dizaines de scrutins candidats/)).toBeInTheDocument();
    expect(screen.getByText(/varie selon les références disponibles/)).toBeInTheDocument();
    expect(
      screen.getByText(/Chaque lecture d'un même projet compte comme un scrutin distinct/)
    ).toBeInTheDocument();
    expect(screen.getByText(/Les non-inscrits sont exclus/)).toBeInTheDocument();
    expect(
      screen.getByText(/ne constitue pas une position ou une consigne officielle du groupe/)
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Les périodes de validité des organes viennent de l'archive historique officielle/
      )
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", {
        name: /Archive historique officielle des acteurs, mandats et organes/,
      })
    ).toHaveAttribute(
      "href",
      expect.stringContaining("AMO30_tous_acteurs_tous_mandats_tous_organes_historique.json.zip")
    );
    expect(screen.getByRole("heading", { name: /49.3, motions de censure/ })).toBeInTheDocument();
    expect(screen.getByText(/ne calcule pas de soutien indirect décisif/)).toBeInTheDocument();
  });

  it("explique la chaîne éditoriale des mesures sur une URL canonique dédiée", () => {
    render(<PresidentialMeasuresMethodologyPage />);

    expect(measuresMetadata.alternates?.canonical).toBe(
      "/methodologie/mesures-presidentielle-2027"
    );
    expect(
      screen.getByRole("heading", { name: "Comment les mesures sont documentées" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Extraction, relecture et publication" })
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Thèmes et sous-thèmes" })).toBeInTheDocument();
    expect(screen.getByText(/site institutionnel officiel/)).toBeInTheDocument();
    expect(screen.getByText(/chaque affirmation est rattachée aux extraits/)).toBeInTheDocument();
    expect(screen.queryByText("Objectif quantifié")).not.toBeInTheDocument();
    expect(
      screen.getByText(/Elle ne prouve pas qu'une proposition n'existe pas/)
    ).toBeInTheDocument();
  });

  it("décrit séparément les condamnations définitives et non définitives", () => {
    render(<MethodologiePage />);

    expect(
      screen.getByRole("heading", { name: "Condamnations définitives (comptabilisées)" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Condamnations non définitives (comptabilisées à part)" })
    ).toBeInTheDocument();
    expect(screen.queryByText("Condamnations (comptabilisées)")).not.toBeInTheDocument();
  });

  it("affiche les listes de sources admises telles que le contrôle des étapes les lit", () => {
    render(<MediaSourcesMethodologyPage />);

    expect(mediaSourcesMetadata.alternates?.canonical).toBe("/methodologie/sources-medias");
    const official = screen.getByRole("list", { name: "Sources officielles admises" });
    const press = screen.getByRole("list", { name: "Médias admis" });
    expect(
      within(official)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
        .sort()
    ).toEqual([...OFFICIAL_SOURCE_HOSTS].sort());
    expect(
      within(press)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
        .sort()
    ).toEqual([...PRESS_SOURCE_HOSTS].sort());
    expect(
      screen.getByRole("heading", { name: `Médias (${PRESS_SOURCE_HOSTS.length} adresses)` })
    ).toBeInTheDocument();
  });

  it("rend la page des médias admis accessible depuis la méthodologie et le sitemap", () => {
    render(<MethodologiePage />);

    expect(screen.getByRole("link", { name: /Médias admis comme sources/ })).toHaveAttribute(
      "href",
      "/methodologie/sources-medias"
    );
    const sitemapSource = readFileSync(join(process.cwd(), "src/app/sitemap.ts"), "utf8");
    expect(sitemapSource).toContain("url: `${SITE_URL}/methodologie/sources-medias`");
  });

  it("publie le protocole des décisions des conseils", () => {
    render(<TerritoireDecisionsMethodologyPage />);

    expect(territoireDecisionsMetadata.alternates?.canonical).toBe(
      "/methodologie/decisions-territoires"
    );
    expect(
      within(screen.getByRole("list", { name: "Communes du pilote" })).getAllByRole("listitem")
    ).toHaveLength(13);
    expect(
      within(screen.getByRole("list", { name: "Matières du socle" })).getAllByRole("listitem")
    ).toHaveLength(8);
  });

  it("explique le classement par notoriété avec les chiffres du calcul", () => {
    const { container } = render(<MethodologiePage />);

    const section = container.querySelector("#classement-notoriete") as HTMLElement;
    expect(section).toBeInTheDocument();
    expect(
      within(section).getByRole("heading", { name: "Classement par notoriété" })
    ).toBeInTheDocument();
    const cells = within(section)
      .getAllByRole("row")
      .slice(1)
      .map((row) => Number(row.lastElementChild?.textContent));
    expect(cells).toEqual([
      SCORE_CAPS.mandate,
      CANDIDACY_CONFIG.presidentialDeclaredBonus,
      SCORE_CAPS.activity,
      SCORE_CAPS.media,
      SCORE_CAPS.recency,
    ]);
    expect(section.textContent).toMatch(/ne compte pas : les affaires\s+judiciaires/);
    expect(section.textContent).toMatch(/ordre alphabétique/);
    expect(GLOSSARY.prominence).toMatch(/Les affaires judiciaires n'y entrent pas/);
  });
});
