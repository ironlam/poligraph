import { describe, expect, it } from "vitest";
import type { FilEvenement } from "@/lib/data/territoire-fil";
import { buildRss } from "@/lib/rss";
import { fluxItem, resolveFluxTerritoire } from "@/lib/territoires/flux";

const senateurs: FilEvenement = {
  id: "ev-1",
  date: "2026-09-27",
  evenement: {
    type: "ELECTION_SENATEURS",
    electionSlug: "senatoriales-2026",
    electionLabel: "Sénatoriales 2026",
    sieges: 4,
  },
  source: { label: "Ministère de l'Intérieur", url: "https://www.interieur.gouv.fr/resultats" },
};

const rapport: FilEvenement = {
  id: "ev-2",
  date: "2026-11-03",
  evenement: {
    type: "RAPPORT_CRC",
    juridictionId: 1,
    document: "RAPPORT_OBSERVATIONS_DEFINITIVES",
    collectivite: "Département du Finistère",
    cahier: null,
    titre: "Département du Finistère : rapport d'observations définitives",
  },
  source: { label: "Cour des comptes", url: "https://www.ccomptes.fr/fr/publications/x" },
};

describe("resolveFluxTerritoire", () => {
  it("résout un département par le slug de sa page", () => {
    expect(resolveFluxTerritoire("departements", "finistere")).toEqual({
      type: "DEP",
      code: "29",
      nom: "Finistère (29)",
      page: "/territoires/departements/finistere",
      flux: "/api/rss/territoires/departements/finistere",
    });
  });

  it("résout une région", () => {
    expect(resolveFluxTerritoire("regions", "bretagne")).toMatchObject({
      type: "REG",
      code: "53",
      nom: "Bretagne",
      flux: "/api/rss/territoires/regions/bretagne",
    });
  });

  it("refuse un slug inconnu, un échelon inconnu et un slug de l'autre échelon", () => {
    expect(resolveFluxTerritoire("departements", "nulle-part")).toBeNull();
    expect(resolveFluxTerritoire("communes", "finistere")).toBeNull();
    expect(resolveFluxTerritoire("regions", "finistere")).toBeNull();
  });
});

describe("fluxItem", () => {
  it("porte la date du fait, la phrase du gabarit et le lien vers la source", () => {
    const item = fluxItem(senateurs);
    expect(item.title).toBe("Sénatoriales 2026 : 4 sièges pourvus.");
    expect(item.link).toBe("https://www.interieur.gouv.fr/resultats");
    expect(item.pubDate.toISOString()).toBe("2026-09-27T00:00:00.000Z");
    expect(item.description).toBe("Source : Ministère de l'Intérieur.");
  });

  it("ajoute le titre officiel d'un rapport, qui distingue deux rapports du même jour", () => {
    expect(fluxItem(rapport).description).toBe(
      "Département du Finistère : rapport d'observations définitives. Source : Cour des comptes."
    );
  });

  it("identifie chaque entrée par son événement, pas par une adresse partagée", () => {
    const autre = { ...senateurs, id: "ev-9" };
    expect(fluxItem(senateurs).guid).not.toBe(fluxItem(autre).guid);
    const xml = buildRss({ title: "t", link: "https://x", description: "d" }, [
      fluxItem(senateurs),
    ]);
    expect(xml).toContain('<guid isPermaLink="false">poligraph:territoire-evenement:ev-1</guid>');
  });
});

describe("buildRss", () => {
  it("garde le guid en permalien par défaut", () => {
    const xml = buildRss({ title: "t", link: "https://x", description: "d" }, [
      {
        title: "a",
        link: "https://x/a",
        description: "",
        pubDate: new Date(0),
        guid: "https://x/a",
      },
    ]);
    expect(xml).toContain('<guid isPermaLink="true">https://x/a</guid>');
  });
});

describe("fluxItem, rendez-vous d'un candidat", () => {
  it("ouvre le titre par le jour du rendez-vous et date l'entrée de sa saisie", () => {
    const item = fluxItem({
      id: "ev-3",
      date: "2027-02-01",
      saisiLe: "2026-12-24T09:00:00.000Z",
      evenement: {
        type: "RENDEZ_VOUS_CANDIDAT",
        nom: "Jean Exemple",
        forme: "MEETING",
        lieu: "Lille",
        confirme: false,
      },
      source: { label: "Site de campagne de Jean Exemple", url: "https://exemple.fr/agenda" },
    });
    expect(item.title).toBe(
      "1er février 2027, Jean Exemple : meeting annoncé sur le site de sa campagne (Lille)."
    );
    expect(item.pubDate.toISOString()).toBe("2026-12-24T09:00:00.000Z");
    expect(item.link).toBe("https://exemple.fr/agenda");
  });
});
