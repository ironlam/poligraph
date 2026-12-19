import { describe, expect, it } from "vitest";
import {
  findVerifiedAffairPressEventSource,
  isVerifiedAffairPressUrl,
} from "@/config/affair-sources";

describe("sources de presse des événements d’affaire", () => {
  const exactHosts = [
    "leparisien.fr",
    "sudouest.fr",
    "ouest-france.fr",
    "infonormandie.com",
    "moselle.tv",
    "radiomelodie.com",
    "demoisellefm.com",
    "franceguyane.fr",
    "lejournaldemayotte.yt",
    "lecanardenchaine.fr",
    "actu-juridique.fr",
    "zinfos974.com",
    "imazpress.com",
  ];

  const completeSource = {
    url: "https://www.lemonde.fr/politique/article/2026/08/27/suivi.html",
    title: "Titre original de l’article",
    publisher: "Le Monde",
    publishedAt: new Date("2026-08-27T08:00:00.000Z"),
    excerpt: "Extrait vérifié dans le contenu de l’article.",
  };

  it("accepte les domaines journalistiques vérifiés et leurs sous-domaines", () => {
    expect(isVerifiedAffairPressUrl(completeSource.url)).toBe(true);
    expect(isVerifiedAffairPressUrl("https://politique.lefigaro.fr/article")).toBe(true);
    expect(isVerifiedAffairPressUrl("https://lemonde.fr.example.net/article")).toBe(false);
  });

  it("accepte franceinfo sous ses deux domaines", () => {
    expect(isVerifiedAffairPressUrl("https://www.franceinfo.fr/politique/article.html")).toBe(true);
    expect(isVerifiedAffairPressUrl("https://www.francetvinfo.fr/politique/article.html")).toBe(
      true
    );
  });

  it("accepte la presse d’outre-mer admise et refuse les domaines qui l’imitent", () => {
    expect(isVerifiedAffairPressUrl("https://www.lnc.nc/article/affaire-des-collaborateurs")).toBe(
      true
    );
    expect(
      isVerifiedAffairPressUrl("https://outremers360.com/bassin-pacifique-appli/article")
    ).toBe(true);
    expect(isVerifiedAffairPressUrl("https://lnc.nc.example.net/article")).toBe(false);
    expect(isVerifiedAffairPressUrl("https://notlnc.nc/article")).toBe(false);
  });

  it("exige une date de publication et un extrait explicites", () => {
    expect(findVerifiedAffairPressEventSource([completeSource])).toEqual(completeSource);
    expect(
      findVerifiedAffairPressEventSource([{ ...completeSource, publishedAt: null }])
    ).toBeNull();
    expect(findVerifiedAffairPressEventSource([{ ...completeSource, excerpt: null }])).toBeNull();
  });

  it.each(exactHosts)("admet le site éditorial %s avec ou sans www", (host) => {
    expect(isVerifiedAffairPressUrl(`https://${host}/article`)).toBe(true);
    expect(isVerifiedAffairPressUrl(`https://www.${host}/article`)).toBe(true);
  });

  it.each(exactHosts)("refuse les imitations et les sous-domaines non vérifiés de %s", (host) => {
    for (const url of [
      `https://${host}.example.net/article`,
      `https://not${host}/article`,
      `https://${host}@example.net/article`,
      `https://blogs.${host}/article`,
      `https://annonceslegales.${host}/article`,
    ]) {
      expect(isVerifiedAffairPressUrl(url), url).toBe(false);
    }
  });

  it.each(exactHosts)("garde les exigences de provenance pour %s", (host) => {
    const source = { ...completeSource, url: `https://${host}/article` };
    expect(findVerifiedAffairPressEventSource([source])).toEqual(source);
    for (const patch of [
      { publishedAt: null },
      { publishedAt: new Date("invalid") },
      { title: " " },
      { publisher: " " },
      { excerpt: null },
      { excerpt: " " },
      { excerpt: "a".repeat(501) },
    ]) {
      expect(findVerifiedAffairPressEventSource([{ ...source, ...patch }])).toBeNull();
    }
  });

  it.each([
    "https://fr.wikipedia.org/wiki/Affaire",
    "https://faitsdivers365.fr/article",
    "https://leclubdesjuristes.com/article",
    "https://example.net/article",
    "URL invalide",
  ])("refuse une source hors registre : %s", (url) => {
    expect(isVerifiedAffairPressUrl(url)).toBe(false);
    expect(findVerifiedAffairPressEventSource([{ ...completeSource, url }])).toBeNull();
  });

  it("ne déduit pas la date depuis une URL datée", () => {
    const sourceWithoutMetadata = {
      ...completeSource,
      publishedAt: null,
    };

    expect(findVerifiedAffairPressEventSource([sourceWithoutMetadata])).toBeNull();
  });
});
