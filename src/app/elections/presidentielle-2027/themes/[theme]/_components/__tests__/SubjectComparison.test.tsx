import { render, screen, within } from "@testing-library/react";
import { VOTE_RELATION_BASIS_LABELS } from "@/config/labels";
import { describe, expect, it } from "vitest";
import type { PublicMeasure } from "@/lib/data/measures";
import type { SubjectCandidateEntry, SubjectPageData } from "@/lib/data/subject-page";
import type { VoteRelation } from "@/lib/measures/vote-relation";
import { SubjectComparison } from "../SubjectComparison";

function measure(over: Partial<PublicMeasure> = {}): PublicMeasure {
  return {
    id: "m-1",
    slug: "camille-riviere-encadrer-les-loyers",
    publishedRevisionId: "rev-1",
    text: "Encadrer les loyers.",
    details: null,
    reviewedAt: new Date("2027-01-16T00:00:00Z"),
    precision: "OBJECTIF_SANS_CHIFFRE",
    theme: "LOGEMENT_URBANISME",
    attribution: "PERSONAL",
    politicianId: "p-1",
    candidacyId: "c-1",
    programEditionId: null,
    withdrawal: null,
    sources: [],
    qualifications: [],
    subtopics: [],
    readerGuides: [],
    ...over,
  };
}

function source(
  over: Partial<PublicMeasure["sources"][number]> = {}
): PublicMeasure["sources"][number] {
  return {
    id: "s-1",
    measureRevisionId: "rev-1",
    sourceKind: "PROGRAMME_PARTI",
    tier: "PRIMARY",
    url: "https://example.org/programme.pdf",
    page: null,
    startAtSeconds: null,
    excerpt: null,
    publishedAt: new Date("2027-01-15T00:00:00Z"),
    createdAt: new Date("2027-01-16T00:00:00Z"),
    ...over,
  };
}

function candidate(
  name: string,
  over: Partial<SubjectCandidateEntry["candidate"]> = {}
): SubjectCandidateEntry["candidate"] {
  return {
    id: `cand-${name}`,
    candidateName: name,
    politicianSlug: null,
    status: "DECLARE",
    sourceUrl: null,
    sourceLabel: null,
    slogan: null,
    accentColor: null,
    partyLabel: "Parti Fixture",
    partyShortName: "PF",
    declaredAt: null,
    ...over,
  };
}

function entry(
  name: string,
  measures: SubjectCandidateEntry["measures"],
  candidateOver: Partial<SubjectCandidateEntry["candidate"]> = {}
): SubjectCandidateEntry {
  return { candidate: candidate(name, candidateOver), measures };
}

function subjectMeasure(
  m: PublicMeasure,
  relation: VoteRelation
): SubjectCandidateEntry["measures"][number] {
  return { measure: m, voteRelation: relation, voteReference: null };
}

function data(over: Partial<SubjectPageData> = {}): SubjectPageData {
  return {
    theme: "LOGEMENT_URBANISME",
    electionSlug: "presidentielle-2027",
    candidates: [],
    candidaciesWithVerifiedMeasure: 2,
    publishable: true,
    requiredCandidaciesWithVerifiedMeasure: 2,
    totalSourcedCandidacies: 3,
    pendingReviewRevisionCount: 0,
    lastReviewedAt: null,
    fallbackPublishableTheme: null,
    siblingThemes: [
      {
        theme: "LOGEMENT_URBANISME",
        label: "Logement & Urbanisme",
        slug: "logement-urbanisme",
        measureCount: 4,
        publishable: true,
      },
      { theme: "SANTE", label: "Santé", slug: "sante", measureCount: 0, publishable: false },
    ],
    totalMeasuresOnTheme: 4,
    readerGuides: [],
    ...over,
  };
}

describe("SubjectComparison", () => {
  it("relie les repères techniques du thème à leur page éditoriale", () => {
    render(
      <SubjectComparison
        data={data({
          readerGuides: [
            { slug: "zones-faibles-emissions", label: "Zone à faibles émissions", measureCount: 2 },
          ],
        })}
      />
    );
    expect(screen.getByRole("link", { name: /Zone à faibles émissions/ })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/reperes/zones-faibles-emissions"
    );
  });

  it("annonce le critère de tri réellement appliqué", () => {
    render(<SubjectComparison data={data()} />);
    expect(
      screen.getByText(
        /Candidatures avec au moins une mesure d'abord, par nom de famille, puis les autres\. Les candidatures retirées sont regroupées en bas de page\./
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/Classées par nom de famille/)).not.toBeInTheDocument();
  });

  it("rend une absence qualifiée, jamais une cellule vide, pour un candidat sans mesure", () => {
    const { container } = render(
      <SubjectComparison
        data={data({
          candidates: [
            entry("Alix", [subjectMeasure(measure({ id: "m-a" }), "SEARCH_NOT_DONE")]),
            entry("Chloe", []),
          ],
        })}
      />
    );
    const absence = container.querySelector('[data-absence-kind="no_measure_published"]');
    expect(absence).not.toBeNull();
  });

  it("garde une mesure retirée visible, avec sa source quand les deux champs sont là", () => {
    render(
      <SubjectComparison
        data={data({
          candidates: [
            entry("Alix", [
              subjectMeasure(measure({ id: "m-in" }), "SEARCH_NOT_DONE"),
              subjectMeasure(
                measure({
                  id: "m-w",
                  text: "Geler les loyers.",
                  withdrawal: {
                    withdrawnAt: new Date("2027-03-01T00:00:00Z"),
                    sourceUrl: "https://example.org/retrait",
                    sourceLabel: "Communiqué de retrait",
                  },
                }),
                "SEARCH_NOT_DONE"
              ),
            ]),
          ],
        })}
      />
    );
    // Un seul rendu à toutes les largeurs : le retrait y figure, sinon une mesure abandonnée se lirait
    // comme encore défendue.
    expect(screen.getAllByText(/Mesure retirée le/)).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: "Communiqué de retrait" })).toHaveLength(1);
  });

  it("n'affiche pas de lien de source de retrait quand le libellé manque", () => {
    render(
      <SubjectComparison
        data={data({
          candidates: [
            entry("Alix", [
              subjectMeasure(measure({ id: "m-in" }), "SEARCH_NOT_DONE"),
              subjectMeasure(
                measure({
                  id: "m-w2",
                  withdrawal: {
                    withdrawnAt: new Date("2027-03-01T00:00:00Z"),
                    sourceUrl: "https://example.org/retrait",
                    sourceLabel: null,
                  },
                }),
                "SEARCH_NOT_DONE"
              ),
            ]),
          ],
        })}
      />
    );
    expect(screen.getAllByText(/Mesure retirée le/)).toHaveLength(1);
    // Le lien de retrait n'apparaît pas. Les autres liens de la page (sources, sujets, méthode)
    // ne sont pas concernés, d'où la portée sur le paragraphe de retrait lui-même.
    for (const ligne of screen.getAllByText(/Mesure retirée le/)) {
      expect(ligne.querySelector("a")).toBeNull();
    }
  });

  it("rend un état explicite sous le seuil, sans comparaison à un seul candidat", () => {
    render(
      <SubjectComparison
        data={data({
          publishable: false,
          candidaciesWithVerifiedMeasure: 1,
          candidates: [entry("Alix", [subjectMeasure(measure(), "SEARCH_NOT_DONE")])],
        })}
      />
    );
    expect(screen.getByText(/Comparaison pas encore disponible/i)).toBeInTheDocument();
    // Under the gate, no candidate column is rendered at all.
    expect(screen.queryByRole("heading", { level: 2, name: "Alix" })).not.toBeInTheDocument();
  });

  it("rend le libellé de base de la relation aux votes", () => {
    render(
      <SubjectComparison
        data={data({
          candidates: [
            entry("Alix", [subjectMeasure(measure({ id: "m-x" }), "NO_VOTE_IN_SCOPE")]),
            entry("Bruno", [subjectMeasure(measure({ id: "m-y" }), "SEARCH_NOT_DONE")]),
          ],
        })}
      />
    );
    // La fixture n'a pas de slug de politicien, donc le nom est un texte et non un lien.
    const ligne = screen.getAllByText("Alix")[0]!.closest("li[data-candidate-row]");
    expect(
      within(ligne as HTMLElement).getByText(/Vote au Parlement vérifié, aucun scrutin proche/)
    ).toBeInTheDocument();
  });

  it("affiche les preuves d'une mesure : source cliquable, nature, niveau et date", () => {
    render(
      <SubjectComparison
        data={data({
          candidates: [
            entry("Alix", [
              subjectMeasure(measure({ id: "m-s", sources: [source()] }), "SEARCH_NOT_DONE"),
            ]),
          ],
        })}
      />
    );
    const liens = screen.getAllByRole("link", { name: "Programme de parti" });
    expect(liens).toHaveLength(1);
    for (const lien of liens) {
      expect(lien).toHaveAttribute("href", "https://example.org/programme.pdf");
      const li = lien.closest("li");
      expect(li).toHaveTextContent("Source primaire");
      expect(li).toHaveTextContent(/janvier 2027/);
    }
  });

  it("rend la source de déclaration de la candidature depuis sa colonne", () => {
    render(
      <SubjectComparison
        data={data({
          candidates: [
            entry("Alix", [subjectMeasure(measure(), "SEARCH_NOT_DONE")], {
              sourceUrl: "https://example.org/annonce",
              sourceLabel: "Discours du 1er mars",
            }),
          ],
        })}
      />
    );
    // La source de déclaration n'est plus répétée par ligne : six libellés de cent caractères
    // écrasaient la première colonne. La page dit que le statut est sourcé et renvoie au champ,
    // qui porte la source de chaque candidature.
    expect(screen.queryByRole("link", { name: "Discours du 1er mars" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Voir les sources de candidature/ })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027#candidatures"
    );
  });

  it("n'affirme rien sur la carrière d'un candidat sans mesure sur le sujet", () => {
    // Régression : la cellule vote rendait « N'a jamais siégé » dès que le thème était vide, une
    // affirmation sur un parcours déduite de l'absence de mesure sur UN sujet. Faux pour tous ceux
    // qui ont siégé, et indéductible de ce que cette page lit.
    const { container } = render(
      <SubjectComparison data={data({ candidates: [entry("Chloe", [])] })} />
    );

    expect(container.querySelector('[data-absence-kind="never_sat"]')).toBeNull();
    expect(screen.queryByText(/jamais siégé/i)).not.toBeInTheDocument();
    // Ce que la ligne dit à la place : l'absence porte sur ce sujet, rien d'autre. Un seul rendu,
    // dans le bloc replié des candidatures sans mesure.
    expect(container.querySelectorAll('[data-absence-kind="no_measure_published"]')).toHaveLength(
      1
    );
    expect(screen.getAllByText(/Aucune mesure publiée sur Logement/).length).toBe(1);
  });

  it("ne rend aucun état de précision sur une mesure publiée", () => {
    const { container } = render(
      <SubjectComparison
        data={data({
          candidates: [
            entry("Alix", [subjectMeasure(measure({ precision: "CHIFFREE" }), "SEARCH_NOT_DONE")]),
          ],
        })}
      />
    );

    expect(container.querySelector("[data-measure-precision]")).toBeNull();
    expect(screen.queryByText("Objectif quantifié")).not.toBeInTheDocument();
    expect(screen.queryByText("Objectif non quantifié")).not.toBeInTheDocument();
  });

  it("ne compte pas une mesure retirée comme une mesure portée", () => {
    // `entry.measures` inclut volontairement les retraits. Une candidature dont tout est retiré ne
    // « porte » plus rien, et le compteur de l'autorité (candidaciesWithVerifiedMeasure) est seul
    // à faire cette distinction.
    const retiree = measure({
      id: "m-out",
      withdrawal: {
        withdrawnAt: new Date("2027-03-01T00:00:00Z"),
        sourceUrl: null,
        sourceLabel: null,
      },
    });
    render(
      <SubjectComparison
        data={data({
          candidaciesWithVerifiedMeasure: 1,
          totalMeasuresOnTheme: 1,
          candidates: [
            entry("Alix", [subjectMeasure(measure({ id: "m-in" }), "SEARCH_NOT_DONE")]),
            entry("Chloe", [subjectMeasure(retiree, "SEARCH_NOT_DONE")]),
          ],
        })}
      />
    );

    // Une seule candidature porte encore une mesure, pas deux.
    expect(
      screen.getByText(/1 candidature en cours porte une mesure sur ce thème/)
    ).toBeInTheDocument();
    expect(screen.getByText(/1 candidature en cours en porte au moins une\./)).toBeInTheDocument();
    // Et sous le nom de celle dont la mesure est retirée, le compte tombe à zéro.
    expect(screen.getAllByText(/aucune mesure sur ce thème/).length).toBe(1);
  });

  it("cite jusqu'à trois mesures et ne replie que les suivantes", () => {
    // La régression que ce test verrouille : une seule mesure était citée, et c'était `measures[0]`
    // d'un `orderBy: createdAt asc`, donc celle importée en premier. Un artefact de pipeline
    // présenté comme un choix éditorial.
    const quatre = [1, 2, 3, 4].map((n) =>
      subjectMeasure(measure({ id: `m-${n}`, text: `Mesure ${n}.` }), "SEARCH_NOT_DONE")
    );
    render(<SubjectComparison data={data({ candidates: [entry("Alix", quatre)] })} />);

    // Trois citées d'emblée, une seule fois chacune.
    for (const n of [1, 2, 3]) {
      expect(screen.getAllByText(new RegExp(`Mesure ${n}\\.`))).toHaveLength(1);
    }
    // Sans page de mesures pour cette candidature (pas de slug dans la fixture), la quatrième reste
    // atteignable par un simple lien vers sa fiche, sans l'appareil de preuves.
    expect(screen.getByText("Lire la dernière mesure sur ce thème")).toBeInTheDocument();
    expect(screen.getAllByText(/Mesure 4\./)).toHaveLength(1);
  });

  it("n'appelle aucune graisse que la fonte de texte ne publie pas", () => {
    // La régression que ce test verrouille : Atkinson Hyperlegible est chargée en 400 et 700, les
    // deux seules graisses de la famille. Le navigateur rabat 500 sur 400 et 600 sur 700, donc
    // `font-medium` rendait une pastille en maigre et `font-semibold` rendait le lien de source
    // aussi gras que le nom de la candidature. Quatre niveaux appelés, deux rendus, et une
    // hiérarchie inversée. La fonte d'affichage (Outfit) publie 700 et 800 et n'est pas concernée.
    const { container } = render(
      <SubjectComparison
        data={data({
          candidates: [
            entry("Alix", [
              subjectMeasure(
                measure({ id: "m-1", sources: [source()], precision: "CHIFFREE" }),
                "SEARCH_NOT_DONE"
              ),
            ]),
          ],
        })}
      />
    );

    // Et l'état fermé aussi : la carte de publication n'est pas rendue par le cas publiable.
    const { container: ferme } = render(<SubjectComparison data={data({ publishable: false })} />);

    for (const racine of [container, ferme]) {
      const fantomes = [...racine.querySelectorAll<HTMLElement>("[class]")].filter((el) => {
        const classes = el.className.toString();
        return (
          !classes.includes("font-display") &&
          (classes.includes("font-medium") || classes.includes("font-semibold"))
        );
      });
      expect(fantomes.map((el) => el.className.toString())).toEqual([]);
    }
  });

  it("bride la longueur de ligne de la mesure et ne laisse plus la source la surclasser", () => {
    // Deux défauts d'un coup. La colonne souple n'avait pas de largeur propre : sur un grand écran
    // la mesure s'étalait sur environ 990 px, soit 120 à 130 caractères là où la bande lisible est
    // 45 à 75. Et le lien de source, seul élément gras de la carte, pesait plus que la phrase qu'il
    // source.
    render(
      <SubjectComparison
        data={data({
          candidates: [
            entry("Alix", [
              subjectMeasure(
                measure({ id: "m-1", text: "Encadrer les loyers.", sources: [source()] }),
                "SEARCH_NOT_DONE"
              ),
            ]),
          ],
        })}
      />
    );

    const phrase = screen.getAllByText(/Encadrer les loyers\./)[0]!;
    expect(phrase.closest("[class*='max-w-']")).not.toBeNull();

    for (const lien of screen.getAllByRole("link", { name: "Programme de parti" })) {
      const classes = lien.className.toString();
      expect(classes).not.toMatch(/font-(bold|semibold|medium|extrabold)/);
      // Le soulignement reste : la couleur ne porte jamais seule l'affordance du lien.
      expect(classes).toContain("underline");
    }
  });

  it("relie chaque mesure citée à sa fiche Poligraph quand cette fiche existe", () => {
    render(
      <SubjectComparison
        data={data({
          candidates: [
            entry(
              "Alix",
              [
                subjectMeasure(
                  measure({
                    id: "m-linked",
                    text: "Construire des logements.",
                    sources: [source()],
                  }),
                  "SEARCH_NOT_DONE"
                ),
              ],
              { politicianSlug: "alix-martin" }
            ),
          ],
        })}
      />
    );

    const liens = screen.getAllByRole("link", { name: /Construire des logements/ });
    expect(liens).toHaveLength(1);
    for (const lien of liens) {
      expect(lien).toHaveAttribute(
        "href",
        "/elections/presidentielle-2027/mesures/camille-riviere-encadrer-les-loyers"
      );
    }
  });

  it("ne dit qu'une fois qu'une candidature ne porte aucune mesure", () => {
    // La carte la plus vide était la plus répétitive : « aucune mesure sur ce sujet » sous le nom,
    // puis « Aucune mesure publiée sur ... » juste en dessous, pour tout contenu.
    render(
      <SubjectComparison
        data={data({
          candidates: [
            entry("Alix", [subjectMeasure(measure({ id: "m-1" }), "SEARCH_NOT_DONE")]),
            entry("Chloe", []),
          ],
        })}
      />
    );

    expect(screen.queryByText(/aucune mesure sur ce thème/)).not.toBeInTheDocument();
    // La phrase qui reste est celle qui nomme le thème, donc la plus informative des deux.
    expect(screen.getAllByText(/Aucune mesure publiée sur Logement/)).toHaveLength(1);
  });

  it("garde la distinction entre une mesure retirée et aucune mesure", () => {
    // Le doublon levé au-dessus ne doit pas emporter ce cas : une candidature dont tout est retiré
    // porte bien des mesures à l'écran, et « aucune mesure sur ce sujet » y dit autre chose.
    const retiree = measure({
      id: "m-out",
      withdrawal: {
        withdrawnAt: new Date("2027-03-01T00:00:00Z"),
        sourceUrl: null,
        sourceLabel: null,
      },
    });
    render(
      <SubjectComparison
        data={data({
          candidaciesWithVerifiedMeasure: 0,
          candidates: [entry("Chloe", [subjectMeasure(retiree, "SEARCH_NOT_DONE")])],
        })}
      />
    );

    expect(screen.getAllByText(/aucune mesure sur ce thème/)).toHaveLength(1);
  });

  it("explique les mentions après les résultats, avec les libellés réels", () => {
    // La mention est l'état d'un rapprochement en cours ; rien sur la page ne disait que ce travail
    // existait, donc « à vérifier » sous une mesure pouvait passer pour une réserve sur la
    // candidature plutôt que sur notre couverture. La légende cite les libellés depuis la source de
    // vérité : un libellé changé sans elle laisserait une clé qui ne correspond à rien.
    render(
      <SubjectComparison
        data={data({
          candidates: [entry("Alix", [subjectMeasure(measure({ id: "m-1" }), "SEARCH_NOT_DONE")])],
        })}
      />
    );

    const summary = screen.getByText("Comprendre les mentions sous les mesures");
    const legende = summary.closest("details");
    expect(legende).not.toBeNull();
    if (legende === null) throw new Error("Guide des mentions introuvable");
    expect(within(legende).getByText(/rapprochons chaque mesure des scrutins/)).toBeInTheDocument();
    for (const libelle of [
      VOTE_RELATION_BASIS_LABELS.SEARCH_NOT_DONE,
      VOTE_RELATION_BASIS_LABELS.NO_VOTE_IN_SCOPE,
    ]) {
      expect(legende.textContent).toContain(libelle);
    }

    // Le contenu utile arrive avant la méthode, qui reste disponible à la demande.
    const tableau = screen.getByRole("list", { name: /Ce que chaque candidature propose/ });
    expect(
      tableau.compareDocumentPosition(legende) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("rend les mesures repliées comme les autres, sans bloc indenté qui casse la lecture", () => {
    // Régression : les mesures dépliées vivaient dans un `border-l-2 pl-3`, une citation dans la
    // citation. Ouvrir le repli coupait la lecture d'une candidature en deux blocs de mise en forme
    // différente, alors que la coupure entre les deux n'est qu'une limite d'affichage.
    const cinq = [1, 2, 3, 4, 5].map((n) =>
      subjectMeasure(measure({ id: `m-${n}`, text: `Mesure ${n}.` }), "SEARCH_NOT_DONE")
    );
    const { container } = render(
      <SubjectComparison data={data({ candidates: [entry("Alix", cinq)] })} />
    );

    // Le repli des mesures, pas celui de la barre latérale des sujets.
    const details = [...container.querySelectorAll("details")].filter((d) =>
      d.textContent?.includes("Replier ces 2 mesures")
    );
    expect(details).toHaveLength(1);
    for (const bloc of details) {
      expect(bloc.querySelector(".border-l-2")).toBeNull();
      expect(bloc.querySelector(".pl-3")).toBeNull();
    }
    // Et le repli propose les deux sens : sans « Replier », les mesures ouvertes n'ont plus de
    // chemin de retour visible vers la forme courte.
    expect(screen.getAllByText("Lire les 2 autres mesures sur ce thème")).toHaveLength(1);
    expect(screen.getAllByText("Replier ces 2 mesures")).toHaveLength(1);
  });

  it("ne replie rien quand la candidature porte trois mesures ou moins", () => {
    const trois = [1, 2, 3].map((n) =>
      subjectMeasure(measure({ id: `m-${n}`, text: `Mesure ${n}.` }), "SEARCH_NOT_DONE")
    );
    render(<SubjectComparison data={data({ candidates: [entry("Alix", trois)] })} />);

    expect(screen.queryByText(/Lire la dernière mesure sur ce thème/)).not.toBeInTheDocument();
    expect(screen.queryByText(/autres mesures sur ce thème/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Replier/)).not.toBeInTheDocument();
  });

  it("rattache chaque état de vote à la mesure citée sans afficher sa précision", () => {
    render(
      <SubjectComparison
        data={data({
          candidates: [
            entry("Alix", [
              subjectMeasure(
                measure({
                  id: "m-1",
                  text: "Construire 200 000 logements.",
                  precision: "CHIFFREE",
                }),
                "SEARCH_NOT_DONE"
              ),
              subjectMeasure(
                measure({ id: "m-2", text: "Encadrer les loyers.", precision: null }),
                "NO_VOTE_IN_SCOPE"
              ),
            ]),
          ],
        })}
      />
    );

    expect(screen.queryByText("Objectif quantifié")).not.toBeInTheDocument();
    expect(screen.queryByText("Précision non renseignée")).not.toBeInTheDocument();
    // Deux états de vote différents restent associés aux deux mesures. Portée sur la ligne du tableau : le
    // paragraphe de méthode cite les mêmes libellés en bas de page.
    const ligne = screen.getAllByText("Alix")[0]!.closest("li[data-candidate-row]") as HTMLElement;
    expect(within(ligne).getAllByText(/Vote au Parlement à vérifier/)).toHaveLength(1);
    expect(
      within(ligne).getAllByText(/Vote au Parlement vérifié, aucun scrutin proche/)
    ).toHaveLength(1);
  });

  it("porte le code couleur de chaque candidature", () => {
    // Régression : la pastille existait mais n'était alimentée que par l'accent éditorial, nul sur
    // toutes les candidatures semées, donc chaque ligne rendait le même gris. La couleur est
    // désormais résolue par l'autorité de lecture (`resolveCandidateAccentColor`).
    const { container } = render(
      <SubjectComparison
        data={data({
          candidates: [
            entry("Alix", [subjectMeasure(measure({ id: "m-1" }), "SEARCH_NOT_DONE")], {
              accentColor: "#cc2443",
            }),
            entry("Chloe", [subjectMeasure(measure({ id: "m-2" }), "SEARCH_NOT_DONE")]),
          ],
        })}
      />
    );

    const colorees = container.querySelectorAll('[data-accent="#cc2443"]');
    expect(colorees).toHaveLength(1);
    for (const pastille of colorees) {
      expect(pastille).toHaveStyle({ backgroundColor: "#cc2443" });
      // Décorative : le nom du parti est écrit à côté, la couleur ne porte jamais seule un fait.
      expect(pastille).toHaveAttribute("aria-hidden", "true");
    }

    // Sans couleur résolue, la pastille reste neutre plutôt que d'emprunter celle d'un autre parti.
    const neutres = container.querySelectorAll('[data-accent="neutre"]');
    expect(neutres).toHaveLength(1);
    for (const pastille of neutres) {
      expect((pastille as HTMLElement).style.backgroundColor).toBe("");
    }
  });

  describe("regroupement des candidatures (#1570)", () => {
    const retrait = {
      withdrawnAt: new Date("2027-03-01T00:00:00Z"),
      sourceUrl: null,
      sourceLabel: null,
    };

    // Ordre alphabétique de l'autorité : Alix, Bruno, Chloe, Dora, Emile. Le composant ne retrie
    // jamais, il répartit.
    function champ(): SubjectCandidateEntry[] {
      return [
        entry("Alix", []),
        entry("Bruno", [subjectMeasure(measure({ id: "m-b" }), "SEARCH_NOT_DONE")], {
          status: "RETIRE",
        }),
        entry("Chloe", [subjectMeasure(measure({ id: "m-c" }), "SEARCH_NOT_DONE")]),
        entry("Dora", [
          subjectMeasure(measure({ id: "m-d", withdrawal: retrait }), "SEARCH_NOT_DONE"),
        ]),
        entry("Emile", [subjectMeasure(measure({ id: "m-e" }), "SEARCH_NOT_DONE")]),
      ];
    }

    function groupe(container: HTMLElement, nom: string): HTMLElement {
      const el = container.querySelector(`[data-candidate-group="${nom}"]`);
      expect(el).not.toBeNull();
      return el as HTMLElement;
    }

    function noms(el: HTMLElement): string[] {
      return Array.from(el.querySelectorAll("[data-candidate-name]")).map(
        (n) => n.getAttribute("data-candidate-name") ?? ""
      );
    }

    it("met en tête les candidatures actives qui portent une mesure, dans l'ordre alphabétique", () => {
      const { container } = render(<SubjectComparison data={data({ candidates: champ() })} />);

      expect(noms(groupe(container, "avec-mesure"))).toEqual(["Chloe", "Emile"]);
    });

    it("replie les candidatures actives sans mesure en cours, y compris celles dont tout est retiré", () => {
      const { container } = render(<SubjectComparison data={data({ candidates: champ() })} />);

      const sans = groupe(container, "sans-mesure");
      expect(sans.tagName).toBe("DETAILS");
      expect(sans).not.toHaveAttribute("open");
      expect(noms(sans)).toEqual(["Alix", "Dora"]);
      expect(
        within(sans).getByText(/2 candidatures sans mesure en cours sur ce thème/)
      ).toBeInTheDocument();
      // La mesure retirée de Dora reste lisible dans le bloc, avec sa ligne de retrait.
      expect(within(sans).getByText(/Mesure retirée le/)).toBeInTheDocument();
    });

    it("regroupe les candidatures retirées en bas, même quand elles portent une mesure", () => {
      const { container } = render(<SubjectComparison data={data({ candidates: champ() })} />);

      const retirees = groupe(container, "retirees");
      expect(retirees.tagName).toBe("DETAILS");
      expect(retirees).not.toHaveAttribute("open");
      expect(noms(retirees)).toEqual(["Bruno"]);
      expect(within(retirees).getByText(/1 candidature retirée/)).toBeInTheDocument();
      // Bruno n'apparaît nulle part ailleurs.
      expect(noms(groupe(container, "avec-mesure"))).not.toContain("Bruno");
      expect(noms(groupe(container, "sans-mesure"))).not.toContain("Bruno");
      // Le bloc des retirées vient après celui des candidatures sans mesure.
      const sans = groupe(container, "sans-mesure");
      expect(
        sans.compareDocumentPosition(retirees) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    });

    it("rend chaque candidature une seule fois, à toutes les largeurs", () => {
      const { container } = render(<SubjectComparison data={data({ candidates: champ() })} />);

      const occurrences = (nom: string) =>
        container.querySelectorAll(`[data-candidate-name="${nom}"]`).length;
      expect(occurrences("Chloe")).toBe(1);
      expect(occurrences("Alix")).toBe(1);
      expect(occurrences("Dora")).toBe(1);
      expect(occurrences("Bruno")).toBe(1);
    });

    it("ne compte dans le chapeau que les candidatures en cours qui portent une mesure", () => {
      // L'autorité compte 3 candidatures avec une mesure défendue, dont Bruno, retiré. Le chapeau
      // et le pied de page doivent dire 2, le nombre de lignes du tableau.
      render(
        <SubjectComparison
          data={data({ candidates: champ(), candidaciesWithVerifiedMeasure: 3 })}
        />
      );

      expect(
        screen.getByText(/2 candidatures en cours en portent au moins une\./)
      ).toBeInTheDocument();
      expect(
        screen.getByText(/2 candidatures en cours portent une mesure sur ce thème/)
      ).toBeInTheDocument();
      expect(screen.queryByText(/réparties entre/)).not.toBeInTheDocument();
    });

    it("n'ouvre pas visuellement le repli interne d'une candidature quand on ouvre son bloc", () => {
      // Régression (revue #1625) : `group-open:` s'active pour tout ancêtre `.group` ouvert. Le bloc
      // replié contient le `<details>` « Lire les N autres mesures » d'une candidature ; si les deux
      // s'appelaient `group`, ouvrir le bloc affichait « Replier » et un chevron tourné sur un repli
      // interne resté fermé. Le bloc porte donc un groupe nommé, et seul ce nom pilote son chevron.
      const quatre = [1, 2, 3, 4].map((n) =>
        subjectMeasure(measure({ id: `m-r${n}`, text: `Mesure ${n}.` }), "SEARCH_NOT_DONE")
      );
      const { container } = render(
        <SubjectComparison
          data={data({ candidates: [entry("Bruno", quatre, { status: "RETIRE" })] })}
        />
      );

      const bloc = groupe(container, "retirees");
      expect(bloc.classList.contains("group")).toBe(false);
      expect(bloc.classList.contains("group/bloc")).toBe(true);
      const chevronDuBloc = bloc.querySelector(":scope > summary > svg") as SVGElement;
      expect(chevronDuBloc.getAttribute("class")).toContain("group-open/bloc:rotate-90");
      // Le repli interne garde son propre groupe, sans nom, et rien d'autre ne le pilote.
      const interne = bloc.querySelector("details details");
      expect(interne).not.toBeNull();
      expect(interne!.classList.contains("group")).toBe(true);
    });

    it("n'affiche aucun bloc replié vide", () => {
      const { container } = render(
        <SubjectComparison
          data={data({
            candidates: [
              entry("Chloe", [subjectMeasure(measure({ id: "m-c" }), "SEARCH_NOT_DONE")]),
              entry("Emile", [subjectMeasure(measure({ id: "m-e" }), "SEARCH_NOT_DONE")]),
            ],
          })}
        />
      );

      expect(container.querySelector('[data-candidate-group="sans-mesure"]')).toBeNull();
      expect(container.querySelector('[data-candidate-group="retirees"]')).toBeNull();
    });
  });

  describe("borne de poids de la page (une page sujet ne grandit pas avec le corpus)", () => {
    function many(n: number, over: Partial<PublicMeasure> = {}) {
      return Array.from({ length: n }, (_, i) =>
        subjectMeasure(
          measure({
            id: `m-${i}`,
            slug: `mesure-${i}`,
            text: `Mesure numéro ${i}.`,
            sources: [source({ id: `s-${i}` })],
            ...over,
          }),
          "SEARCH_NOT_DONE"
        )
      );
    }

    it("ne rend que trois mesures et un lien vers la page de mesures de la candidature", () => {
      render(
        <SubjectComparison
          data={data({
            candidates: [entry("Alix", many(40), { politicianSlug: "alix-martin" })],
          })}
        />
      );
      const citees = screen.getAllByRole("link", { name: /Mesure numéro/ });
      expect(citees).toHaveLength(3);
      const lien = screen.getByRole("link", { name: /Voir les 40 mesures de Alix sur ce thème/ });
      expect(lien).toHaveAttribute(
        "href",
        "/elections/presidentielle-2027/candidats/alix-martin/mesures?theme=logement-urbanisme"
      );
      expect(screen.queryByText(/autres mesures sur ce thème/)).not.toBeInTheDocument();
    });

    it("ne lie pas une page de mesures qui répondrait 404, faute de source primaire", () => {
      render(
        <SubjectComparison
          data={data({
            candidates: [
              entry(
                "Alix",
                many(5).map((m) => ({
                  ...m,
                  measure: { ...m.measure, sources: [source({ tier: "SECONDARY" })] },
                })),
                { politicianSlug: "alix-martin" }
              ),
            ],
          })}
        />
      );
      expect(screen.queryByRole("link", { name: /Voir les \d+ mesures/ })).not.toBeInTheDocument();
      // Sans fiche, la page de chaque mesure répond 404 aussi : aucune n'est liée, et les deux
      // mesures au-delà du quota restent sur la page, repliées, avec leurs preuves.
      expect(screen.queryByRole("link", { name: /Mesure numéro/ })).not.toBeInTheDocument();
      expect(screen.getByText("Lire les 2 autres mesures sur ce thème")).toBeInTheDocument();
      expect(screen.getByText(/Mesure numéro 4\./)).toBeInTheDocument();
      expect(screen.getAllByRole("list", { name: "Sources de la mesure" })).toHaveLength(5);
    });

    it("cite d'abord les mesures défendues, puis les retirées hors quota restent listées", () => {
      const retrait = {
        withdrawnAt: new Date("2027-03-01T00:00:00Z"),
        sourceUrl: null,
        sourceLabel: null,
      };
      const retirees = many(2, { withdrawal: retrait }).map((m, i) => ({
        ...m,
        measure: { ...m.measure, id: `w-${i}`, slug: `retiree-${i}`, text: `Retirée ${i}.` },
      }));
      render(
        <SubjectComparison
          data={data({
            candidates: [
              entry("Alix", [...retirees, ...many(4)], { politicianSlug: "alix-martin" }),
            ],
          })}
        />
      );
      // Les retirées, importées en premier, ne prennent pas la place des mesures défendues : elles
      // sont dans le repli, pas parmi les trois citées.
      for (const ligne of screen.getAllByText(/Mesure retirée le/)) {
        expect(ligne.closest("details")).not.toBeNull();
      }
      expect(screen.getByRole("link", { name: /Voir les 4 mesures de Alix/ })).toBeInTheDocument();
      expect(screen.getByText("Lire les 2 mesures retirées")).toBeInTheDocument();
      // Une mesure retirée n'a pas de fiche publique : citée sans lien, avec sa date de retrait.
      expect(screen.getByText(/Retirée 0\./)).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /Retirée 0/ })).not.toBeInTheDocument();
      expect(screen.getAllByText(/Mesure retirée le/)).toHaveLength(2);
    });
  });
});
