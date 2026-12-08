import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CandidateFicheDetail } from "@/lib/data/politician-candidacy";
import {
  CandidateReaderGuides,
  CandidateSynthesis,
  CandidateThemes,
  CandidateTransparency,
} from "../_components/CandidateFicheBlocks";

type Theme = CandidateFicheDetail["themes"][number];

function theme(over: Partial<Theme> = {}): Theme {
  return {
    theme: "SANTE",
    slug: "sante",
    measureCount: 1,
    synthesis: null,
    measures: [
      {
        id: "m1",
        slug: "rouvrir-des-maternites",
        text: "Rouvrir des maternités de proximité.",
        sourceUrl: null,
      },
    ],
    subtopics: [],
    ...over,
  };
}

describe("CandidateSynthesis", () => {
  it("rend une colonne de lecture bornée et de vrais paragraphes", () => {
    const { container } = render(
      <CandidateSynthesis
        synthesis={"Parcours documenté.\n\nPrincipaux thèmes du programme."}
        generatedAt={new Date("2026-09-01T00:00:00.000Z")}
        measureCount={70}
      />
    );

    // Ciblé sans passer par son nom accessible : `aria-labelledby` pointe sur le titre, donc
    // nommer la région ici ferait dépendre ce test de mise en page du libellé éditorial, que le
    // test suivant possède déjà.
    const section = screen.getByRole("region");
    expect(section.firstElementChild).toHaveClass("max-w-[78ch]");
    expect(screen.getByText("Parcours documenté.").tagName).toBe("P");
    expect(screen.getByText("Principaux thèmes du programme.").tagName).toBe("P");
    expect(container.querySelector("[class*='whitespace-pre-line']")).not.toBeInTheDocument();
  });

  it("annonce dans son titre que le programme est proposé", () => {
    // Le titre porte seul la modalité du bloc. La prose générée écrit les mesures au présent de
    // l'indicatif (« les premières consommations sont rendues gratuites »), donc un retour à un
    // titre neutre comme « En résumé » laisserait le lecteur prendre un programme pour un état
    // du pays, sans que rien d'autre sur la page ne le rattrape.
    render(
      <CandidateSynthesis
        synthesis={"Parcours documenté.\n\nLes consommations sont rendues gratuites."}
        generatedAt={null}
        measureCount={70}
      />
    );

    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "Parcours et programme proposé"
    );
  });

  it.each([
    { measureCount: 1, expected: "et de la mesure publiée ci-dessous" },
    { measureCount: 70, expected: "et des 70 mesures publiées ci-dessous" },
  ])("accorde la légende sur $measureCount mesure(s)", ({ measureCount, expected }) => {
    // La branche du singulier laissait tomber le nombre au lieu de l'accord, et la légende
    // annonçait « et des mesures publiées » pour une candidature qui n'en a qu'une.
    const { container } = render(
      <CandidateSynthesis
        synthesis={"Parcours documenté.\n\nUn axe de programme."}
        generatedAt={null}
        measureCount={measureCount}
      />
    );

    expect(container.textContent).toContain(expected);
  });

  it("énonce l'absence de résumé au lieu de retirer le bloc", () => {
    // `null` recouvre deux cas que le loader confond : aucune génération encore passée, et résumé
    // retiré par `isSynthesisContradictedByMeasures`. La phrase doit rester vraie des deux, donc
    // elle ne promet ni délai ni travail en cours.
    const { container } = render(
      <CandidateSynthesis synthesis={null} generatedAt={null} measureCount={70} />
    );

    expect(screen.getByRole("region")).toBeInTheDocument();
    expect(container.textContent).toContain("Aucun résumé à jour n'est disponible");
    // La légende de provenance daterait un texte qui n'existe pas.
    expect(container.textContent).not.toContain("Texte généré à partir");
    expect(screen.getByRole("link", { name: /Vérifier dans les mesures/ })).toBeInTheDocument();
  });
});

describe("CandidateThemes", () => {
  it("rend TOUTES les mesures d'un sujet, jamais un échantillon", () => {
    // La régression que ça verrouille : la fiche citait la première mesure de chaque sujet et
    // comptait le reste, si bien qu'une candidature à dix-neuf mesures en montrait treize au plus.
    // Un `list[0]` réintroduit dans le loader repasserait ici en silence sans ce test.
    render(
      <CandidateThemes
        themes={[
          theme({
            measureCount: 3,
            measures: [
              {
                id: "m1",
                slug: "premiere-mesure",
                text: "Première mesure santé.",
                sourceUrl: null,
              },
              {
                id: "m2",
                slug: "deuxieme-mesure",
                text: "Deuxième mesure santé.",
                sourceUrl: null,
              },
              {
                id: "m3",
                slug: "troisieme-mesure",
                text: "Troisième mesure santé.",
                sourceUrl: null,
              },
            ],
          }),
        ]}
        electionSlug="presidentielle-2027"
        candidateSlug="camille-riviere"
        measureCount={3}
        lastReviewedAt={null}
      />
    );

    expect(screen.getByText("Première mesure santé.")).toBeInTheDocument();
    expect(screen.getByText("Deuxième mesure santé.")).toBeInTheDocument();
    expect(screen.getByText("Troisième mesure santé.")).toBeInTheDocument();
  });

  it("relie chaque mesure à sa fiche Poligraph", () => {
    render(
      <CandidateThemes
        themes={[theme()]}
        electionSlug="presidentielle-2027"
        candidateSlug="camille-riviere"
        measureCount={1}
        lastReviewedAt={null}
      />
    );

    expect(screen.getByRole("link", { name: /Voir la mesure : Rouvrir/ })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/mesures/rouvrir-des-maternites"
    );
  });

  it("rend une synthèse thématique publiée dans le HTML avant les mesures", () => {
    render(
      <CandidateThemes
        themes={[
          theme({
            synthesis: {
              claims: [
                {
                  text: "Les mesures portent sur les maternités et l’accès aux soins de proximité.",
                  measures: [
                    {
                      id: "m1",
                      slug: "rouvrir-des-maternites",
                      text: "Rouvrir des maternités de proximité.",
                      sourceUrl: "https://example.org/programme.pdf",
                    },
                  ],
                },
              ],
            },
          }),
        ]}
        electionSlug="presidentielle-2027"
        candidateSlug="camille-riviere"
        measureCount={1}
        lastReviewedAt={null}
      />
    );

    const heading = screen.getByRole("heading", { level: 3, name: "Santé" });
    const synthesis = screen.getByText(/Les mesures portent sur les maternités/);
    const measure = screen.getByText("Rouvrir des maternités de proximité.");
    expect(
      heading.compareDocumentPosition(synthesis) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      synthesis.compareDocumentPosition(measure) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(screen.getByText(/puis relue par Poligraph/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Voir la mesure citée et sa source : Rouvrir/ })
    ).toHaveAttribute("href", "/elections/presidentielle-2027/mesures/rouvrir-des-maternites");
  });

  it("regroupe les références nombreuses derrière un seul contrôle lisible", () => {
    const citedMeasures = Array.from({ length: 4 }, (_, index) => ({
      id: `m${index + 1}`,
      slug: `mesure-${index + 1}`,
      text: `Mesure citée ${index + 1}.`,
      sourceUrl: "https://example.org/programme.pdf",
    }));
    render(
      <CandidateThemes
        themes={[
          theme({
            measureCount: 4,
            measures: citedMeasures,
            synthesis: {
              claims: [
                {
                  text: "La synthèse rassemble plusieurs engagements institutionnels.",
                  measures: citedMeasures,
                },
              ],
            },
          }),
        ]}
        electionSlug="presidentielle-2027"
        candidateSlug="camille-riviere"
        measureCount={16}
        lastReviewedAt={null}
      />
    );

    expect(screen.getByText("Voir les 4 mesures citées")).toBeInTheDocument();
    expect(screen.queryByText("Voir la mesure et sa source")).not.toBeInTheDocument();
    const evidence = screen.getByRole("list", {
      name: "Mesures qui étayent l’affirmation 1",
    });
    expect(within(evidence).getAllByRole("link")).toHaveLength(4);
    expect(within(evidence).getByRole("link", { name: "Mesure citée 1." })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/mesures/mesure-1"
    );
  });

  it("n'affiche aucun extrait arbitraire pour un grand programme", () => {
    const measures = Array.from({ length: 16 }, (_, index) => ({
      id: `m${index + 1}`,
      slug: `mesure-${index + 1}`,
      text: `Mesure ${index + 1}.`,
      sourceUrl: null,
    }));
    render(
      <CandidateThemes
        themes={[theme({ measureCount: measures.length, measures })]}
        electionSlug="presidentielle-2027"
        candidateSlug="camille-riviere"
        measureCount={16}
        lastReviewedAt={null}
      />
    );

    expect(screen.queryByText("Mesure 1.")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voir ces mesures" })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/candidats/camille-riviere/mesures?theme=sante"
    );
  });

  it("ouvre directement la mesure quand un thème d'un grand programme n'en contient qu'une", () => {
    render(
      <CandidateThemes
        themes={[theme()]}
        electionSlug="presidentielle-2027"
        candidateSlug="camille-riviere"
        measureCount={16}
        lastReviewedAt={null}
      />
    );

    expect(screen.getByRole("link", { name: "Voir cette mesure" })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/mesures/rouvrir-des-maternites"
    );
  });

  it("ne perd aucune mesure au regroupement, sur plusieurs sujets", () => {
    render(
      <CandidateThemes
        themes={[
          theme({
            theme: "SANTE",
            slug: "sante",
            measureCount: 2,
            measures: [
              { id: "s1", slug: "sante-un", text: "Santé un.", sourceUrl: null },
              { id: "s2", slug: "sante-deux", text: "Santé deux.", sourceUrl: null },
            ],
          }),
          theme({
            theme: "TRANSPORTS",
            slug: "transports",
            measureCount: 1,
            measures: [
              { id: "t1", slug: "transports-un", text: "Transports un.", sourceUrl: null },
            ],
          }),
        ]}
        electionSlug="presidentielle-2027"
        candidateSlug="camille-riviere"
        measureCount={3}
        lastReviewedAt={null}
      />
    );

    const section = screen.getByRole("region", { name: /programme/i });
    // Trois textes de mesure rendus, pas deux têtes de liste.
    expect(within(section).getByText("Santé un.")).toBeInTheDocument();
    expect(within(section).getByText("Santé deux.")).toBeInTheDocument();
    expect(within(section).getByText("Transports un.")).toBeInTheDocument();
  });

  it("porte un lien de source par mesure qui en a une, et rien pour les autres", () => {
    render(
      <CandidateThemes
        themes={[
          theme({
            measureCount: 2,
            measures: [
              {
                id: "m1",
                slug: "avec-source",
                text: "Avec source.",
                sourceUrl: "https://example.org/programme.pdf",
              },
              { id: "m2", slug: "sans-source", text: "Sans source.", sourceUrl: null },
            ],
          }),
        ]}
        electionSlug="presidentielle-2027"
        candidateSlug="camille-riviere"
        measureCount={2}
        lastReviewedAt={null}
      />
    );

    const liens = screen.getAllByRole("link", { name: /source externe/i });
    expect(liens).toHaveLength(1);
    expect(liens[0]).toHaveAttribute("href", "https://example.org/programme.pdf");
    expect(liens[0]).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("mène vers la page dédiée du candidat", () => {
    render(
      <CandidateThemes
        themes={[theme()]}
        electionSlug="presidentielle-2027"
        candidateSlug="camille-riviere"
        measureCount={1}
        lastReviewedAt={null}
      />
    );

    const lien = screen.getByRole("link", { name: /Explorer la mesure/ });
    expect(lien).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/candidats/camille-riviere/mesures"
    );
  });

  it("n'affiche rien quand aucun sujet n'est couvert", () => {
    const { container } = render(
      <CandidateThemes
        themes={[]}
        electionSlug="presidentielle-2027"
        candidateSlug="camille-riviere"
        measureCount={0}
        lastReviewedAt={null}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("relie la page thème seulement quand elle est indexable", () => {
    render(
      <CandidateThemes
        themes={[theme(), theme({ theme: "SOCIAL_TRAVAIL", slug: "social-travail" })]}
        electionSlug="presidentielle-2027"
        candidateSlug="camille-riviere"
        measureCount={2}
        lastReviewedAt={null}
        comparableThemes={new Set(["SANTE"])}
      />
    );

    const liens = screen.getAllByRole("link", { name: /Comparer les candidats sur ce thème/ });
    expect(liens).toHaveLength(1);
    expect(liens[0]).toHaveAttribute("href", "/elections/presidentielle-2027/themes/sante");
  });
});

describe("CandidateReaderGuides", () => {
  it("relie chaque repère à sa page et ne rend rien sans repère", () => {
    const { container, rerender } = render(
      <CandidateReaderGuides guides={[{ slug: "parquet", label: "Parquet (ministère public)" }]} />
    );
    expect(screen.getByRole("link", { name: "Parquet (ministère public)" })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/reperes/parquet"
    );

    rerender(<CandidateReaderGuides guides={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("CandidateTransparency", () => {
  it("ne présente pas toutes les procédures comme un compteur à charge", () => {
    render(
      <CandidateTransparency
        candidacyStatus="DECLARE"
        declarationCount={2}
        probityConvictionCount={1}
        probityNonDefinitiveConvictionCount={1}
        politicianSlug="camille-riviere"
      />
    );

    expect(screen.getByText("1 condamnation documentée")).toBeInTheDocument();
    expect(screen.getByText("Déclarations de la présidentielle 2027")).toBeInTheDocument();
    expect(screen.getByText("Pas encore de publication officielle")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Transparence et probité" })).toBeInTheDocument();
    expect(screen.getByText(/au moins en première instance/)).toBeInTheDocument();
    expect(screen.getByText(/Présomption d'innocence/)).toBeInTheDocument();
    expect(screen.queryByText(/procédures documentées/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voir le détail sur sa fiche" })).toHaveAttribute(
      "href",
      "/politiques/camille-riviere"
    );
    expect(
      screen.getByRole("link", { name: "Affaires judiciaires de tous les candidats" })
    ).toHaveAttribute("href", "/elections/presidentielle-2027/affaires-judiciaires");
  });
});
