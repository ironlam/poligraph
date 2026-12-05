import { describe, expect, it } from "vitest";
import {
  buildSenateDossierIndex,
  extractSenateDossierKey,
  planSenateScrutinRefresh,
  senateDossierKey,
} from "@/lib/votes/senate-dossier-link";

describe("dossier d'un scrutin du Sénat", () => {
  it("lit le nom de fichier du dossier, en http comme en https", () => {
    expect(senateDossierKey("http://www.senat.fr/dossier-legislatif/pjlf2027.html")).toBe(
      "pjlf2027"
    );
    expect(senateDossierKey("https://www.senat.fr/dossier-legislatif/PPL25-866.html")).toBe(
      "ppl25-866"
    );
    expect(senateDossierKey("https://www.senat.fr/leg/pjl26-172.html")).toBeNull();
    expect(senateDossierKey(null)).toBeNull();
  });

  it("garde le dossier d'une page qui n'en nomme qu'un, même cité deux fois", () => {
    const html = `
      <a href="/dossier-legislatif/pjl26-172.html">Le dossier législatif</a>
      <a href="https://www.senat.fr/dossier-legislatif/pjl26-172.html#timeline">Étapes</a>
      <a href="/leg/">Textes</a>`;
    expect(extractSenateDossierKey(html)).toBe("pjl26-172");
  });

  it("ne choisit pas entre deux dossiers nommés par la même page", () => {
    const html = `
      <a href="/dossier-legislatif/pjlf2027.html">A</a>
      <a href="/dossier-legislatif/plfss2027.html">B</a>`;
    expect(extractSenateDossierKey(html)).toBeNull();
    expect(extractSenateDossierKey("<p>Aucun lien</p>")).toBeNull();
  });

  it("écarte de l'index un nom de fichier porté par deux dossiers", () => {
    const index = buildSenateDossierIndex([
      { id: "plf", senatUrl: "http://www.senat.fr/dossier-legislatif/pjlf2027.html" },
      { id: "a", senatUrl: "http://www.senat.fr/dossier-legislatif/pjl24-869.html" },
      { id: "b", senatUrl: "https://www.senat.fr/dossier-legislatif/pjl24-869.html" },
      { id: "sans", senatUrl: null },
    ]);
    expect([...index]).toEqual([["pjlf2027", "plf"]]);
  });

  describe("mise à niveau d'un scrutin déjà enregistré", () => {
    const stored = { title: "sur l'article 3", type: "ARTICLE", dossierLegislatifId: null };

    it("ne produit aucune écriture quand tout est déjà aligné", () => {
      expect(
        planSenateScrutinRefresh(stored, { title: stored.title, type: "ARTICLE", dossierId: null })
      ).toBeNull();
    });

    it("rattache le dossier, corrige le titre et le type", () => {
      expect(
        planSenateScrutinRefresh(
          { title: "sur &laquo; X &raquo;", type: "ARTICLE", dossierLegislatifId: null },
          { title: "sur « X »", type: "AMENDEMENT", dossierId: "d1" }
        )
      ).toEqual({ title: "sur « X »", type: "AMENDEMENT", dossierLegislatifId: "d1" });
    });

    it("ne retire jamais un dossier déjà rattaché", () => {
      expect(
        planSenateScrutinRefresh(
          { ...stored, dossierLegislatifId: "d1" },
          { title: stored.title, type: "ARTICLE", dossierId: null }
        )
      ).toBeNull();
    });
  });
});
