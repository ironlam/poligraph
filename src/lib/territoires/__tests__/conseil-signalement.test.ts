import { describe, expect, it } from "vitest";
import {
  estSurSiteOfficiel,
  grouperParSeance,
  isAdresseDocument,
  verdictDateSeance,
} from "../conseil-signalement";
import { phraseEvenement, parseEvenementPayload } from "../evenements";

describe("isAdresseDocument", () => {
  it.each([
    ["https://www.ville-poissy.fr/pv.pdf", true],
    ["https://mairie.example.org/conseil?seance=3", true],
    ["http://www.ville-poissy.fr/pv.pdf", false],
    ["https://10.0.0.1/pv.pdf", false],
    ["https://[::1]/pv.pdf", false],
    ["https://intranet/pv.pdf", false],
    ["https://ville.fr:8443/pv.pdf", false],
    ["https://a:b@ville.fr/pv.pdf", false],
    [`https://ville.fr/${"a".repeat(600)}`, false],
  ])("%s -> %s", (url, attendu) => {
    expect(isAdresseDocument(url)).toBe(attendu);
  });
});

describe("verdictDateSeance", () => {
  const today = "2027-01-15";
  it("accepte une séance passée", () => {
    expect(verdictDateSeance("2026-12-10", ["PROCES_VERBAL"], today)).toBe("OK");
  });
  it("refuse une séance trop ancienne", () => {
    expect(verdictDateSeance("2019-06-01", ["PROCES_VERBAL"], today)).toBe("TROP_ANCIENNE");
  });
  it("n'accepte une séance à venir que pour un ordre du jour seul, et pas trop loin", () => {
    expect(verdictDateSeance("2027-01-20", ["ORDRE_DU_JOUR"], today)).toBe("OK");
    expect(verdictDateSeance("2027-01-20", ["ORDRE_DU_JOUR", "VIDEO"], today)).toBe("FUTURE");
    expect(verdictDateSeance("2027-03-01", ["ORDRE_DU_JOUR"], today)).toBe("FUTURE");
  });
});

describe("estSurSiteOfficiel", () => {
  it("reconnaît le site de l'annuaire et ses sous-domaines", () => {
    expect(
      estSurSiteOfficiel("https://ville-poissy.fr/pv.pdf", "https://www.ville-poissy.fr")
    ).toBe(true);
    expect(
      estSurSiteOfficiel("https://deliberations.ville-poissy.fr/x", "https://www.ville-poissy.fr/")
    ).toBe(true);
  });
  it("ne confond pas un domaine qui finit pareil", () => {
    expect(estSurSiteOfficiel("https://faux-ville-poissy.fr/x", "https://ville-poissy.fr")).toBe(
      false
    );
    expect(estSurSiteOfficiel("https://ville-poissy.fr/x", null)).toBe(false);
  });
});

describe("grouperParSeance", () => {
  it("regroupe par date, la plus récente d'abord, documents dans l'ordre fixe", () => {
    const rows = [
      { date: "2026-11-05", document: "PROCES_VERBAL" as const },
      { date: "2026-12-10", document: "VIDEO" as const },
      { date: "2026-12-10", document: "ORDRE_DU_JOUR" as const },
    ];
    const { seances, tronque } = grouperParSeance(rows, 10);
    expect(seances.map((s) => s.date)).toEqual(["2026-12-10", "2026-11-05"]);
    expect(seances[0]!.documents.map((d) => d.document)).toEqual(["ORDRE_DU_JOUR", "VIDEO"]);
    expect(tronque).toBe(false);
    expect(grouperParSeance(rows, 1).tronque).toBe(true);
  });
});

describe("événement DOCUMENT_CONSEIL_MUNICIPAL", () => {
  it("se lit et se dit sans rien du contenu", () => {
    const evenement = parseEvenementPayload("DOCUMENT_CONSEIL_MUNICIPAL", {
      document: "PROCES_VERBAL",
    });
    expect(evenement).not.toBeNull();
    expect(phraseEvenement(evenement!)).toBe("Conseil municipal : procès-verbal de la séance.");
  });
  it("refuse un champ inconnu", () => {
    expect(
      parseEvenementPayload("DOCUMENT_CONSEIL_MUNICIPAL", { document: "VIDEO", resume: "x" })
    ).toBeNull();
  });
});
