import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommuneDossier } from "@/lib/data/territoires";
import { getCollectivitesForCommune } from "@/config/collectivites-particulieres";
import { DEPARTMENT_OUTLINES } from "@/config/territoires-shapes";
import { dossier, grandeCommune, interco, papeete, paris, reunion, withMaire } from "./fixtures";

const mocks = vi.hoisted(() => ({
  getCommuneDossier: vi.fn(),
  getRendezVousCommune: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("@/lib/data/territoire-annulation", () => ({
  getCommuneElectionAnnulee: vi.fn(async () => null),
  getCommuneDelegationSpeciale: vi.fn(async () => null),
}));
vi.mock("@/lib/data/territoire-fil", () => ({
  getFilTerritoire: vi.fn(async () => []),
  getRapportsCrcTerritoire: vi.fn(async () => []),
}));
vi.mock("@/lib/data/territoire-voisines", () => ({
  getCommunesVoisines: vi.fn(async () => [{ inseeCode: "29075", name: "Guipavas" }]),
}));
vi.mock("@/lib/data/territoire-coordonnees", () => ({
  getCoordonneesTerritoire: vi.fn(async () => null),
}));
vi.mock("@/lib/data/commune-rendez-vous", () => ({
  getRendezVousCommune: (code: string) => mocks.getRendezVousCommune(code),
}));
vi.mock("@/lib/data/territoire-comptes", () => ({
  getEchellesComptesPubliees: vi.fn(async () => []),
  getComptesTerritoire: vi.fn(async () => ({ dernierExercice: null, agregats: [], source: null })),
}));
vi.mock("@/lib/data/parrainages", () => ({
  getParrainagesCommuneBlocs: async () => [],
  getParrainagesDepartementResumes: async () => [],
}));
vi.mock("@/lib/data/territoire-votes", () => ({
  getVotesDeputesDepartement: vi.fn(async () => ({ scrutins: [], deputeSlugs: [] })),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  usePathname: () => "/territoires/communes/75056",
}));
vi.mock("@/lib/data/territoires", () => ({
  getCommuneDossier: (code: string) => mocks.getCommuneDossier(code),
}));
// The history reader hits the database: the page then falls back on the dossier's own scrutins.
vi.mock("@/lib/data/territoire-chiffres", () => ({
  getCommuneChiffres: () => Promise.resolve(null),
}));
vi.mock("@/lib/data/territoire-elections", () => ({
  getCommuneElections: () => Promise.resolve(null),
}));

import Page, { dynamic, generateMetadata } from "../page";
import { getFilTerritoire } from "@/lib/data/territoire-fil";

const BANDEAU = 'section[aria-labelledby="commune-titre"]';

async function render(data: CommuneDossier | null, code = data?.identity.inseeCode ?? "35238") {
  mocks.getCommuneDossier.mockResolvedValue(data);
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ code }) }));
  const document = new DOMParser().parseFromString(html, "text/html");
  const text = document.body.textContent?.replace(/\s+/g, " ").trim() ?? "";
  return { html, document, text };
}

const metadataFor = async (data: CommuneDossier | null, code = "35238") => {
  mocks.getCommuneDossier.mockResolvedValue(data);
  return generateMetadata({ params: Promise.resolve({ code }) });
};

beforeEach(() => vi.clearAllMocks());

describe("/territoires/communes/[code]", () => {
  it("rend la commune à la requête, sans écriture dans le cache ISR", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("ne lie aucune page de décisions tant qu'aucune n'est publiée", async () => {
    const { document, text } = await render(dossier());
    expect(
      document.querySelector('a[href="/territoires/communes/rennes-35238/decisions"]')
    ).toBeNull();
    expect(text).not.toContain("Décisions");
  });

  it("lie la page des décisions dès qu'une décision est publiée", async () => {
    const { document } = await render({ ...dossier(), decisionsPubliees: 2 });
    expect(
      document.querySelector('a[href="/territoires/communes/rennes-35238/decisions"]')?.textContent
    ).toBe("Décisions");
  });

  it("lie les communes proches du département", async () => {
    const { document } = await render(dossier());
    expect(
      document.querySelector(
        'nav[aria-labelledby="voisines-titre"] a[href="/territoires/communes/guipavas-29075"]'
      )?.textContent
    ).toBe("Guipavas");
  });

  it("affiche la superficie en km² avec sa source, et rien quand elle est inconnue", async () => {
    const base = dossier();
    const sans = await render(base);
    expect(sans.text).not.toContain("Superficie");

    const avec = await render({
      ...base,
      surface: { hectares: 5033.19, source: base.surface.source },
    });
    expect(avec.text).toContain("Superficie");
    expect(avec.text).toContain("50,3 km²");
    expect(avec.text).toContain("geo.api.gouv.fr, surface de la commune");
    expect(avec.text).not.toContain("IGN");
  });

  it("montre les rendez-vous à venir au-dessus du fil, et ni bloc ni mention sans eux", async () => {
    vi.mocked(getFilTerritoire).mockResolvedValue([
      {
        id: "ev-1",
        date: "2026-10-03",
        evenement: { type: "CHANGEMENT_MAIRE", nom: "Claire Martin", predecesseur: null },
        source: { label: "Répertoire national des élus", url: "https://www.data.gouv.fr/rne" },
      },
    ]);
    const sans = await render(dossier());
    expect(mocks.getRendezVousCommune).toHaveBeenCalledWith("35238");
    expect(sans.text).not.toMatch(/rendez-vous/i);

    mocks.getRendezVousCommune.mockResolvedValueOnce({
      aVenir: true,
      totalAVenir: 1,
      passes: [],
      cartes: [
        {
          id: "r1",
          date: "2027-01-05",
          forme: "DEPLACEMENT",
          confirme: false,
          commune: { nom: "Rennes (Ille-et-Vilaine)", href: "/territoires/communes/rennes-35238" },
          annonceUrl: "https://exemple-campagne.fr/agenda",
          presseUrl: null,
          candidat: { nom: "Jeanne Exemple", href: "/x" },
        },
      ],
    });
    const { html } = await render(dossier());
    const bloc = html.indexOf('id="rendez-vous-titre"');
    expect(bloc).toBeGreaterThan(-1);
    expect(bloc).toBeLessThan(html.indexOf('id="fil-territoire"'));
    vi.mocked(getFilTerritoire).mockResolvedValue([]);
  });

  it("répond 404 pour un code sans commune", async () => {
    await expect(render(null, "99999")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("présente le maire établi avec sa date et sa source, sans confirmation inventée", async () => {
    const { document, text } = await render(dossier());

    expect(document.querySelector("h1")?.textContent).toBe("Rennes");
    expect(document.querySelector('a[href="/politiques/camille-exemple"]')).not.toBeNull();
    expect(text).toContain("En fonction depuis le 22 mars 2026.");
    expect(text).toContain("Source : Répertoire National des Élus");
    expect(text).not.toContain("dernière confirmation");
    expect(text).toContain("Composition actuelle non établie");
  });

  it("montre la nuance officielle de la liste du maire, attribuée par le ministère, avec son bloc", async () => {
    const base = dossier();
    const { document, text } = await render({
      ...base,
      maire: {
        ...base.maire,
        liste2026: { listName: "Rennes comme nous l'aimons", enTete: true, nuanceCode: "LDSV" },
      },
    });

    expect(text).toContain("En tête de « Rennes comme nous l'aimons »");
    expect(text).toContain("Droite souverainiste");
    expect(text).toContain("Bloc : Droite.");
    expect(text).toContain(
      "Classement attribué par l'État selon la grille du ministère de l'Intérieur"
    );
    expect(text).toContain("ni un choix des candidats, ni leur appartenance à un parti");
    // A reading aid stays visible but reads after the data: the 12 px note scale.
    const note = [...document.querySelectorAll("#vos-elus p")].find((p) =>
      p.textContent?.startsWith("Classement attribué par l'État")
    );
    expect(note?.className).toContain("text-[0.75rem]");
    // No party next to the mayor: its source cannot be traced for a local profile.
    expect(document.querySelector('#vos-elus a[href^="/partis/"]')).toBeNull();
  });

  it("rappelle la règle du seuil pour une liste de petite commune, sans nuance inventée", async () => {
    const base = dossier();
    const { text } = await render({
      ...base,
      population: { ...base.population, value: 800 },
      maire: {
        ...base.maire,
        liste2026: { listName: "Ensemble pour le village", enTete: true, nuanceCode: null },
      },
    });

    expect(text).toContain("En tête de « Ensemble pour le village »");
    expect(text).toContain("L'État n'attribue de nuance qu'aux listes des communes de 3 500");
    expect(text).toContain("chefs-lieux d'arrondissement");
    expect(text).not.toContain("Bloc :");
  });

  it("détaille les adjoints par rang, repliés, dans une commune indexable, et pas en dessous du seuil", async () => {
    const base = dossier();
    const membre = (lastName: string, functionLabel: string | null) => ({
      lastName,
      firstName: "A",
      subdivisionLabel: null,
      functionLabel,
    });
    const conseilMunicipal = {
      state: "DISPONIBLE" as const,
      recordedCount: 3,
      membres: [
        membre("Maire", "Maire"),
        membre("Un", "1er adjoint au Maire"),
        membre("Deux", "2ème adjoint au Maire"),
      ],
      registerDate: "2026-08-11T00:00:00.000Z",
      source: { label: "Répertoire national des élus", url: null },
    };
    const titre = (document: Document) =>
      [...document.querySelectorAll("#vos-elus summary")].find(
        (s) => s.textContent === "Adjointes et adjoints au maire (2)"
      );

    const grande = await render({ ...base, conseilMunicipal });
    const volet = titre(grande.document)?.closest("details");
    expect(volet?.hasAttribute("open")).toBe(false);
    const rangs = [...(volet?.querySelectorAll("ol li") ?? [])];
    expect(rangs.map((li) => li.textContent)).toEqual(["Rang 1A Un", "Rang 2A Deux"]);
    // The register wording is masculine for everyone: it is not repeated beside a name.
    expect(volet?.textContent).not.toContain("adjoint au Maire");

    const petite = await render({
      ...base,
      conseilMunicipal,
      population: { ...base.population, value: 150 },
    });
    expect(titre(petite.document)).toBeUndefined();
    expect(petite.text).toContain("Voir les 3 membres");
  });

  it("situe la commune sur l'échelle des territoires, avec la source des compétences", async () => {
    const { document } = await render(dossier());
    const echelle = document.querySelector('section[aria-labelledby="echelle-titre"]')!;
    const barreaux = [...echelle.querySelectorAll("ol > li")];

    expect(barreaux).toHaveLength(3);
    expect(barreaux[0]?.getAttribute("aria-current")).toBe("true");
    expect(barreaux[0]?.textContent).toContain("Commune · cette page");
    expect(barreaux[0]?.querySelector("a")).toBeNull();
    expect([...echelle.querySelectorAll("ol a")].map((a) => a.getAttribute("href"))).toEqual([
      "/territoires/departements/ille-et-vilaine",
      "/territoires/regions/bretagne",
    ]);
    expect(echelle.textContent).toContain("Collèges, aide sociale");
    expect(echelle.textContent).toContain("à titre indicatif et non exhaustif");
    expect(echelle.textContent).toContain("Vérifié le 15 novembre 2026");
    expect(
      echelle.querySelector('a[href^="https://www.collectivites-locales.gouv.fr/"]')
    ).not.toBeNull();
  });

  it("dit comment agir, avec le tribunal du territoire, les sources officielles et l'avertissement", async () => {
    const { document } = await render(dossier());
    const agir = document.querySelector("#agir")!;

    expect(agir.querySelector("h2")?.textContent).toBe("Agir");
    expect([...agir.querySelectorAll("h3")].map((h) => h.textContent)).toEqual([
      "Assister au conseil municipal",
      "Obtenir un document",
      "Contacter la mairie",
      "Demander une consultation",
      "S'inscrire pour voter",
      "Contester une décision",
    ]);
    // The one fact proper to the territory: Ille-et-Vilaine is in the jurisdiction of Rennes.
    expect(agir.textContent).toContain(
      "le tribunal administratif compétent est en principe celui qui siège à Rennes."
    );
    expect(agir.textContent).toContain("ne remplace pas un conseil juridique");
    expect(agir.textContent).toContain("Vérifié le 15 novembre 2026.");
    // Hosts and wording of the links are checked on the configuration itself.
    expect(agir.querySelectorAll('a[target="_blank"][rel="noopener noreferrer"]')).toHaveLength(15);
  });

  it("montre sous « Agir » les coordonnées de la fiche officielle de la mairie", async () => {
    const { getCoordonneesTerritoire } = await import("@/lib/data/territoire-coordonnees");
    vi.mocked(getCoordonneesTerritoire).mockResolvedValueOnce({
      modifieLe: "2026-09-01",
      fiche: {
        nom: "Mairie - Rennes",
        adresse: { lignes: ["Place de la Mairie"], codePostal: "35000", commune: "Rennes" },
        adressePostale: null,
        telephone: null,
        courriel: null,
        siteWeb: null,
        horaires: [],
        horairesNote: null,
        ficheUrl: "https://lannuaire.service-public.gouv.fr/bretagne/ille-et-vilaine/abc",
      },
    });
    const { document } = await render(dossier());
    expect(getCoordonneesTerritoire).toHaveBeenLastCalledWith("COM", "35238");
    expect(document.querySelector("#agir")!.textContent).toContain(
      "Place de la Mairie, 35000 Rennes"
    );
  });

  it("donne le tribunal d'une collectivité d'outre-mer selon son propre ressort", async () => {
    const { document } = await render(papeete());
    const agir = document.querySelector("#agir")!;
    expect(agir.textContent).toContain("celui qui siège à Papeete.");
    // The CGCT applies to the communes of Polynésie française (article L. 2573-5).
    // Neither the consultation nor the registration to vote is asserted for an overseas
    // collectivité: their application there was not verified.
    expect([...agir.querySelectorAll("h3")].map((h) => h.textContent)).toEqual([
      "Assister au conseil municipal",
      "Obtenir un document",
      "Contacter la mairie",
      "Contester une décision",
    ]);
    expect(agir.textContent).toContain(
      "Code général des collectivités territoriales, article L. 2121-18"
    );
  });

  it("donne la date de dernière confirmation quand elle existe", async () => {
    const base = dossier();
    const date = "2026-10-01T00:00:00.000Z";
    const { document } = await render({
      ...base,
      maire: { ...base.maire, lastConfirmedAt: date },
      coverage: base.coverage.map((c) => (c.bloc === "maire" ? { ...c, date } : c)),
    });
    // The dated detail lives in the sources panel, with the link to the source.
    const maire = [...document.querySelectorAll("#sources details li")].find((li) =>
      li.textContent?.startsWith("Maire")
    );
    expect(maire?.textContent).toContain("dernière confirmation le 1 octobre 2026");
    expect(maire?.querySelector("a")?.getAttribute("href")).toBe(
      "https://www.data.gouv.fr/fr/datasets/repertoire-national-des-elus-1/"
    );
  });

  it("ne nomme personne quand le maire n'est pas établi", async () => {
    const { document, text } = await render(withMaire("NON_ETABLI"));

    expect(document.querySelector(BANDEAU)?.textContent).toContain(
      "Titulaire non établi : les données enregistrées ne permettent pas de désigner le maire avec certitude."
    );
    expect(document.querySelector(`${BANDEAU} a[href^='/politiques/']`)).toBeNull();
    expect(text).toContain("Le maire en fonction n'est pas établi dans Poligraph.");
    // The head of list may still be named in the results, never as mayor.
    expect(document.querySelector("#vos-elus a[href^='/politiques/']")).toBeNull();
  });

  it("dit l'absence de maire en mots, sans zéro ni tiret", async () => {
    const { document, text } = await render(withMaire("ABSENT"));

    expect(document.querySelector(BANDEAU)?.textContent).toContain(
      "Aucun maire en fonction n'est enregistré."
    );
    expect(document.querySelector(`${BANDEAU} a[href^='/politiques/']`)).toBeNull();
    expect(text).toContain("Aucun maire en fonction n'est enregistré pour Rennes dans Poligraph.");
    expect(text).not.toMatch(/[—–]/);
  });

  it("garde la réserve d'adresse sur le député et renvoie vers Mon député", async () => {
    const { document, text } = await render(dossier());

    expect(text).toContain("1re circonscription");
    expect(text).toContain("Selon votre adresse, une autre circonscription peut s'appliquer");
    expect(document.querySelector('a[href="/mon-depute"]')).not.toBeNull();
    expect(
      document.querySelector('#parlement a[href="/territoires/departements/ille-et-vilaine"]')
        ?.textContent
    ).toBe("Ille-et-Vilaine (35) : sénateurs et députés");
    expect(text).not.toMatch(/partie (nord|sud)/);
  });

  it("donne le style bloc, avec sa flèche, aux liens seuls sur leur ligne", async () => {
    const { document } = await render(dossier());
    // A body-text paragraph holding one link and nothing else: a name in a title is not one.
    const seuls = [...document.querySelectorAll("p.text-sm")]
      .map((p) => ({ p, a: p.children[0] }))
      .filter(({ p, a }) => p.children.length === 1 && a?.tagName === "A")
      .filter(({ p, a }) => p.textContent?.trim() === a!.textContent?.trim())
      .map(({ a }) => a!);
    expect(seuls.map((a) => a.textContent)).toContain(
      "Ille-et-Vilaine (35) : sénateurs et députés"
    );
    for (const a of seuls) {
      expect(a.className, a.textContent ?? "").not.toMatch(/(^| )underline( |$)/);
      expect(a.querySelector("svg"), a.textContent ?? "").not.toBeNull();
    }
  });

  it("accorde la fonction à la civilité enregistrée", async () => {
    const { document, text } = await render(dossier());
    expect(text).toContain("Députée : Dominique Député");
    expect(document.querySelector("#parlement")?.textContent).toContain(
      "députée de cette circonscription"
    );
  });

  it("n'accorde rien au hasard quand la civilité est inconnue", async () => {
    const base = dossier();
    const depute = { ...base.parlement.deputes.deputes[0]!, civility: null };
    const { text } = await render({
      ...base,
      parlement: { ...base.parlement, deputes: { ...base.parlement.deputes, deputes: [depute] } },
    });
    expect(text).toContain("À l'Assemblée nationale : Dominique Député");
    expect(text).not.toMatch(/Dominique Député · député|député·e|député\(e\)/);
  });

  it("nomme le député de la circonscription enregistrée avec la réserve, jamais comme certain", async () => {
    const { document } = await render(grandeCommune());
    const header = document.querySelector(BANDEAU)?.textContent ?? "";
    const section = document.querySelector("#parlement")?.textContent ?? "";

    expect(header).toContain("1re circonscription enregistrée");
    expect(header).toContain("Selon l'adresse, vérifiez avec Mon député.");
    expect(header).not.toContain("Dominique Député");
    expect(section).toContain(
      "Rien n'établit que la commune relève de cette seule circonscription"
    );
    expect(section).toContain("Dominique Député");
    expect(document.querySelector('#parlement a[href="/mon-depute"]')).not.toBeNull();
  });

  it("ne désigne aucun député dans une commune à plusieurs circonscriptions", async () => {
    const { document, text } = await render(paris());

    expect(text).toContain("Plusieurs circonscriptions législatives couvrent Paris");
    expect(document.querySelector("#parlement a[href^='/politiques/']")).toBeNull();
  });

  it("affiche la note de collectivité particulière et les maires de secteur repliés", async () => {
    const { document, text } = await render(paris());

    expect(text).toContain("Ville de Paris");
    expect(text).toContain("Loi n° 2017-257 du 28 février 2017 relative au statut de Paris");
    const details = document.querySelector("#vos-elus details");
    expect(details?.hasAttribute("open")).toBe(false);
    expect(details?.textContent).toContain("Alex Secteur");
  });

  it("présente les résultats dans la teinte de marque, sans couleur ni étiquette de parti", async () => {
    const { document, text } = await render(dossier());

    expect(text).toContain("Municipales 2026");
    expect(text).toContain("1er tour (15 mars 2026), participation 63,3 %");
    expect(text).toContain("54,2 %");
    expect(text).toContain("élue au 1er tour");
    const bars = [...document.querySelectorAll("#elections li [style]")];
    expect(bars).toHaveLength(2);
    for (const bar of bars) {
      // One brand hue for every list: never a party colour. The elected list is the solid one.
      expect(bar.className).toMatch(/bg-primary/);
      expect(bar.className).not.toMatch(/bg-(red|blue|green|orange|yellow|pink|purple)/);
      expect(bar.getAttribute("style")).toMatch(/^width:\s*[\d.]+%;?$/);
    }
    expect(
      document.querySelector('a[href="/elections/municipales-2026/communes/35238"]')
    ).not.toBeNull();
    expect(text).toContain("Présidentielle 2027 : les résultats de la commune apparaîtront ici");
  });

  it("ne déclare pas élue au 1er tour une liste majoritaire sans le quart des inscrits établi", async () => {
    const base = dossier();
    const block = base.elections.municipales2026!;
    const { text } = await render({
      ...base,
      elections: {
        ...base.elections,
        municipales2026: {
          ...block,
          listes: block.listes.map((l) => ({
            ...l,
            electionAuPremierTour: "NON_ETABLI" as const,
          })),
        },
      },
    });
    expect(text).toContain("54,2 %");
    expect(text).not.toContain("élue au 1er tour");
  });

  it("dit qu'aucun résultat n'est enregistré", async () => {
    const { text } = await render(papeete());
    expect(text).toContain("Aucun résultat des municipales 2026 n'est enregistré");
  });

  it("navigue par onglets d'un mot, sans onglet Décisions ni badge de dossier", async () => {
    const { document, text } = await render(dossier());

    const anchors = [...document.querySelectorAll('nav[aria-label="Sections de la page"] a')];
    expect(anchors.map((a) => a.getAttribute("href"))).toEqual([
      "#vos-elus",
      "#parlement",
      "#elections",
      "#agir",
    ]);
    expect(anchors.map((a) => a.textContent)).toEqual(["Élus", "Parlement", "Élections", "Agir"]);
    for (const id of ["vos-elus", "parlement", "elections", "agir", "sources"]) {
      expect(document.getElementById(id), id).not.toBeNull();
    }
    // The sub-page left the tabs: it stays one click away, from its own section.
    expect(
      document.querySelector('#elections a[href="/territoires/communes/rennes-35238/elections"]')
    ).not.toBeNull();
    expect(document.getElementById("vos-elus-titre")?.textContent).toBe("Vos élus");
    // The former anchor still lands inside the section.
    expect(document.querySelector("#vos-elus #qui-decide")).not.toBeNull();
    expect(text).not.toContain("Qui décide");
    expect(text).not.toMatch(/Décisions|Socle officiel|Dossier curé|superficie/i);
    // No intercommunality block without an import. The word itself belongs to the fixed text of
    // the territories ladder, which is why the check is scoped to the elected-officials section.
    expect(document.querySelector("#vos-elus")?.textContent).not.toMatch(/intercommunalit/i);
    expect(
      document.querySelectorAll('section[aria-labelledby="echelle-titre"] ol > li')
    ).toHaveLength(3);
    const volet = document.querySelector("#sources details");
    expect(volet?.hasAttribute("open")).toBe(false);
    expect(volet?.querySelector("summary")?.textContent).toBe("Sources de cette page");
    expect(volet?.textContent).toContain("Conseil municipal : non établi dans nos données");
  });

  it("propose la réutilisation et le signalement existants", async () => {
    const { document } = await render(dossier());

    expect(document.querySelectorAll('a[href="/api/v1/territoires/communes/35238"]').length).toBe(
      2
    );
    const report = document.querySelector('a[href^="/signaler"]');
    expect(report?.textContent).toBe("Signaler une erreur");
    expect(report?.getAttribute("href")).toBe("/signaler?from=%2Fterritoires%2Fcommunes%2F75056");
    expect(document.querySelector('a[href="/methodologie"]')).not.toBeNull();
    expect(document.querySelector('a[href*="csv"]')).toBeNull();
  });

  it("dessine la silhouette du département avec le repère de la commune, en décor", async () => {
    const { document } = await render(dossier());

    const svgs = [...document.querySelectorAll(`${BANDEAU} svg:not(.lucide)`)];
    expect(svgs.length).toBeGreaterThan(0);
    expect(svgs.every((svg) => svg.getAttribute("aria-hidden") === "true")).toBe(true);
    expect(document.querySelector("[data-territory-marker]")).not.toBeNull();
  });

  it.each([
    ["La Réunion", reunion, "974"],
    ["Polynésie française", papeete, "987"],
  ] as const)(
    "dessine en %s le contour du territoire et le repère de la commune",
    async (_, make, code) => {
      const { document } = await render(make());

      const svgs = [...document.querySelectorAll(`${BANDEAU} svg:not(.lucide)`)];
      // Its own territory, never metropolitan France: no mini inset overseas.
      expect(svgs).toHaveLength(1);
      expect(svgs[0]!.getAttribute("aria-hidden")).toBe("true");
      expect(svgs[0]!.getAttribute("viewBox")).toBe(DEPARTMENT_OUTLINES[code]!.viewBox);
      expect(svgs[0]!.querySelector("path")!.getAttribute("d")).toBe(DEPARTMENT_OUTLINES[code]!.d);
      expect(document.querySelector("[data-territory-marker]")).not.toBeNull();
    }
  );

  it("relie la commune d'un DROM à sa région", async () => {
    const { document, text } = await render(reunion());

    expect(text).toContain("Commune · Code INSEE 97411");
    expect(document.querySelector('a[href="/territoires/regions/la-reunion"]')).not.toBeNull();
  });

  it("présente une COM hors région, avec son statut et sans région", async () => {
    const { document, text } = await render(papeete());
    const crumbs = [...document.querySelectorAll('nav[aria-label="Fil d\'Ariane"] li')].map((li) =>
      li.textContent?.replace(/[‹›]/g, "")
    );

    expect(crumbs).toEqual([
      "Accueil",
      "Territoires",
      "Outre-mer",
      "Polynésie française (987)",
      "Papeete",
    ]);
    expect(text).toContain("Collectivité d'outre-mer hors région");
    expect(text).toContain("Circonscription non renseignée");
    expect(document.querySelector('a[href^="/territoires/regions/"]')).toBeNull();
  });

  it("date la population par son millésime et sa date d'entrée en vigueur, avec la source", async () => {
    const base = dossier();
    const { document, text } = await render({
      ...base,
      population: {
        value: 230890,
        vintage: {
          millesime: 2023,
          effectiveFrom: "2026-01-01",
          producer: "INSEE",
          sourceLabel: "INSEE, populations de référence 2023 (décret n° 2025-1362)",
          sourceUrl: "https://www.insee.fr/fr/statistiques/8680726",
          importedAt: "2026-10-11T08:00:00.000Z",
        },
        importedAt: "2026-10-11T08:00:00.000Z",
        source: {
          label: "INSEE, populations de référence 2023 (décret n° 2025-1362)",
          url: "https://www.insee.fr/fr/statistiques/8680726",
        },
      },
    });

    const hero = document.querySelector(BANDEAU)?.textContent ?? "";
    expect(hero).toContain("Population municipale 2023, en vigueur au 1er janvier 2026 (INSEE)");
    expect(hero).not.toContain("geo.api.gouv.fr");
    expect(
      document.querySelector(`${BANDEAU} a[href="https://www.insee.fr/fr/statistiques/8680726"]`)
    ).not.toBeNull();
    expect(document.querySelector("#sources")?.textContent).toContain(
      "vérifiée le 11 octobre 2026"
    );
    expect(text).not.toContain("importée le");
  });

  it("porte la source propre d'une collectivité à recensement distinct", async () => {
    const base = papeete();
    const { document } = await render({
      ...base,
      population: {
        value: 26654,
        vintage: {
          millesime: 2022,
          effectiveFrom: "2023-01-01",
          producer: "ISPF",
          sourceLabel: "ISPF et INSEE, recensement de la Polynésie française 2022",
          sourceUrl: "https://www.insee.fr/fr/statistiques/6689891",
          importedAt: "2026-10-11T08:00:00.000Z",
        },
        importedAt: "2026-10-11T08:00:00.000Z",
        source: {
          label: "ISPF et INSEE, recensement de la Polynésie française 2022",
          url: "https://www.insee.fr/fr/statistiques/6689891",
        },
      },
    });

    expect(document.querySelector(BANDEAU)?.textContent).toContain(
      "Population municipale 2022, en vigueur au 1er janvier 2023 (ISPF)"
    );
  });

  it("sans série millésimée, n'invente aucun millésime", async () => {
    const { document, text } = await render(dossier());

    expect(document.querySelector(BANDEAU)?.textContent).toContain(
      "source INSEE via geo.api.gouv.fr"
    );
    expect(text).not.toMatch(/en vigueur au/);
    expect(text).toContain("importée le");
  });

  it("ne présente pas un district des TAAF comme une commune", async () => {
    const base = papeete();
    const { text } = await render({
      ...base,
      identity: {
        ...base.identity,
        inseeCode: "98411",
        name: "Îles Saint-Paul et Nouvelle-Amsterdam",
        department: {
          code: "984",
          name: "Terres australes et antarctiques françaises",
          slug: null,
        },
        territoireHorsRegion: {
          code: "984",
          name: "Terres australes et antarctiques françaises",
          statut: "Territoire d'outre-mer à statut particulier (loi du 6 août 1955)",
        },
      },
    });

    expect(text).toContain("District · ");
    // No town hall and no municipal council: no « Agir » block, and no tab leading to it.
    expect(text).not.toContain("Contacter la mairie");
    expect(text).not.toContain("Agir");
    expect(text).toContain("Pas de conseil municipal");
    expect(text).not.toContain("Composition actuelle non établie");
    expect(text).not.toContain("Présidentielle 2027");
  });

  it("met la réponse principale (le maire) avant les repères secondaires", async () => {
    const { document } = await render(withMaire("NON_ETABLI"));
    const bandeau = document.querySelector(BANDEAU)!;
    const facts = [...bandeau.querySelectorAll("dt")].map((dt) => dt.textContent);
    expect(facts).toEqual(["Population", "Conseil municipal", "Parlement"]);
    const phrase = [...bandeau.querySelectorAll("p")].find((p) =>
      p.textContent?.startsWith("Titulaire non établi")
    )!;
    expect(
      phrase.compareDocumentPosition(bandeau.querySelector("dl")!) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("publie un JSON-LD AdministrativeArea limité aux faits affichés", async () => {
    const { document } = await render(dossier());
    const blocks = [...document.querySelectorAll('script[type="application/ld+json"]')].map(
      (s) => JSON.parse(s.textContent ?? "{}") as Record<string, unknown>
    );
    const area = blocks.find((b) => b["@type"] === "AdministrativeArea");

    expect(area).toMatchObject({
      name: "Rennes",
      url: "https://poligraph.fr/territoires/communes/rennes-35238",
      identifier: { "@type": "PropertyValue", propertyID: "Code INSEE", value: "35238" },
      containedInPlace: { name: "Ille-et-Vilaine" },
    });
    expect(JSON.stringify(area)).not.toMatch(/geo|population|latitude/i);
  });
});

describe("metadata /territoires/communes/[code]", () => {
  it("donne un titre nominatif, une description factuelle et une canonique", async () => {
    const m = await metadataFor(dossier());

    expect(m.title).toBe("Rennes (35) : maire Camille Exemple, élus et résultats 2026");
    expect(m.description).toContain("Maire : Camille Exemple.");
    expect(m.alternates?.canonical).toBe("/territoires/communes/rennes-35238");
    expect(m.robots).toBeUndefined();
  });

  it("ne promet pas de maire non établi dans le titre et ne l'indexe pas", async () => {
    const m = await metadataFor(withMaire("NON_ETABLI"));

    expect(m.title).toBe("Rennes (35) : élus et résultats 2026");
    expect(m.robots).toEqual({ index: false, follow: true });
  });

  it("n'indexe pas une petite commune", async () => {
    const base = dossier();
    const m = await metadataFor({ ...base, population: { ...base.population, value: 150 } });
    expect(m.robots).toEqual({ index: false, follow: true });
  });

  it("noindex une commune introuvable", async () => {
    const m = await metadataFor(null, "99999");
    expect(m.robots).toEqual({ index: false, follow: true });
  });
});

describe("intercommunalité", () => {
  const MGP = {
    siren: "200054781",
    name: "Métropole du Grand Paris",
    nature: "METRO" as const,
    natureLabel: "métropole",
  };
  const PLAINE = {
    siren: "200057867",
    name: "Plaine Commune",
    nature: "EPT" as const,
    natureLabel: "établissement public territorial",
  };

  /** Text of the intercommunality card, located by its label. */
  function card(document: Document, label: string): Element | null {
    const p = [...document.querySelectorAll("#vos-elus p")].find((el) => el.textContent === label);
    return p?.parentElement ?? null;
  }

  it("nomme la MGP et l'EPT, nature en toutes lettres, situation et source, sans compétence", async () => {
    const intercommunalite = interco("DISPONIBLE", [MGP, PLAINE]);
    // The reader adds the coverage entry with the block: the fixture does it here.
    const coverage = [
      ...dossier().coverage,
      {
        bloc: "intercommunalite" as const,
        state: "DISPONIBLE" as const,
        source: intercommunalite.source,
        date: intercommunalite.situationDate,
      },
    ];
    const { document } = await render(dossier({ intercommunalite, coverage }));
    const el = card(document, "Intercommunalité");
    const text = el?.textContent?.replace(/\s+/g, " ") ?? "";

    expect(text).toContain("Métropole du Grand Paris");
    expect(text).toContain("Métropole, situation au 1er janvier 2026");
    expect(text).toContain("Plaine Commune");
    expect(text).toContain("Établissement public territorial, situation au 1er janvier 2026");
    expect(text).not.toMatch(/compétence/i);
    // Each body links to its page (lot D). The sources are named once on the line of the block,
    // then dated in « Sources de cette page ».
    expect([...(el?.querySelectorAll("a") ?? [])].map((a) => a.getAttribute("href"))).toEqual([
      "/territoires/intercommunalites/metropole-du-grand-paris-200054781",
      "/territoires/intercommunalites/plaine-commune-200057867",
    ]);
    expect(text).not.toContain("Source");
    const bloc = [...document.querySelectorAll("#vos-elus > p")].at(-1)?.textContent ?? "";
    expect(bloc).toContain("INSEE, EPCI à fiscalité propre au 1er janvier 2026");
    expect(bloc).toContain("INSEE, établissements publics territoriaux au 1er janvier 2026");
    const volet = [...document.querySelectorAll("#sources details li")].map((li) =>
      li.textContent?.replace(/\s+/g, " ")
    );
    expect(volet).toContain(
      "Intercommunalité, Métropole du Grand Paris : situation au 1 janvier 2026, dernière vérification le 12 octobre 2026Source : INSEE, EPCI à fiscalité propre au 1er janvier 2026 (nouvel onglet)"
    );
    expect(volet.find((l) => l?.startsWith("Intercommunalité, Plaine Commune"))).toContain(
      "Source : INSEE, établissements publics territoriaux au 1er janvier 2026"
    );
  });

  it("garde le maire avant l'intercommunalité dans l'ordre de lecture", async () => {
    const { html } = await render(dossier({ intercommunalite: interco("DISPONIBLE", [MGP]) }));
    expect(html.indexOf("Camille Exemple")).toBeGreaterThan(-1);
    expect(html.indexOf("Camille Exemple")).toBeLessThan(html.indexOf("Métropole du Grand Paris"));
  });

  it("ne présente pas la Métropole de Lyon comme une intercommunalité", async () => {
    const lyon = {
      siren: "200046977",
      name: "Métropole de Lyon",
      nature: "MET69" as const,
      natureLabel: "collectivité territoriale à statut particulier",
    };
    const { document, text } = await render(
      dossier({ intercommunalite: interco("DISPONIBLE", [lyon]) })
    );
    expect(card(document, "Intercommunalité")).toBeNull();
    expect(text).toContain(
      "Rennes est sur le territoire de la Métropole de Lyon, une collectivité territoriale à statut particulier et non une intercommunalité. Situation au 1er janvier 2026."
    );
  });

  it("ne répète pas la Métropole de Lyon déjà présentée par la note de statut de Lyon", async () => {
    const lyon = {
      siren: "200046977",
      name: "Métropole de Lyon",
      nature: "MET69" as const,
      natureLabel: "collectivité territoriale à statut particulier",
    };
    const base = dossier({ intercommunalite: interco("DISPONIBLE", [lyon]) });
    const { text } = await render({
      ...base,
      identity: {
        ...base.identity,
        inseeCode: "69123",
        name: "Lyon",
        collectivitesParticulieres: getCollectivitesForCommune("69123"),
      },
    });
    expect(text).toContain("Lyon fait partie de la Métropole de Lyon");
    expect(text).not.toContain("non une intercommunalité");
  });

  it("dit l'absence établie par la source pour une île mono-communale", async () => {
    const { text } = await render(dossier({ intercommunalite: interco("AUCUNE") }));
    expect(text).toContain("Aucune intercommunalité à fiscalité propre");
    expect(text).toContain(
      "Selon l'INSEE, Rennes n'appartient à aucune intercommunalité à fiscalité propre. Situation au 1er janvier 2026."
    );
  });

  it("dit « non établie » pour une collectivité d'outre-mer, jamais « aucune »", async () => {
    const { text } = await render({ ...papeete(), intercommunalite: interco("NON_ETABLI") });
    expect(text).toContain("Non établie");
    expect(text).toContain(
      "Ce territoire (Polynésie française) ne figure pas dans les fichiers nationaux de l'INSEE : l'intercommunalité de Papeete n'est pas établie dans Poligraph."
    );
    expect(text).not.toContain("Aucune intercommunalité");
  });
});

describe("absence de composant client cartographique", () => {
  const ROOT = process.cwd();
  it.each([
    "src/app/territoires/communes/[code]/page.tsx",
    "src/components/territoires/CommuneBandeau.tsx",
    "src/components/territoires/TerritoireBandeau.tsx",
    "src/components/territoires/TerritoireOnglets.tsx",
    "src/components/territoires/LigneSource.tsx",
    "src/components/territoires/EchelleTerritoires.tsx",
    "src/components/territoires/Agir.tsx",
    "src/components/territoires/CommuneSections.tsx",
    "src/components/territoires/IntercommunaliteCard.tsx",
    "src/components/territoires/TerritoryShape.tsx",
  ])("%s reste un composant serveur sans bibliothèque de carte", (path) => {
    const source = readFileSync(join(ROOT, path), "utf8");
    expect(source).not.toMatch(/^["']use client["']/m);
    expect(source).not.toMatch(/leaflet|maplibre|mapbox|react-simple-maps|d3-geo/);
  });
});
