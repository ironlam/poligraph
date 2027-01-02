import { classifyVoteScope } from "@/lib/scrutin-scope";
import { describe, expect, it } from "vitest";
import {
  chamberParticipationAverage,
  groupAgreement,
  keyTextTitle,
  parliamentaryMandateLine,
  PART_TITLE_PATTERN,
  WHOLE_TEXT_TITLE_PATTERN,
} from "../parliamentary-overview";

describe("parliamentaryMandateLine", () => {
  it("nomme la circonscription puis le département, accordé au féminin", () => {
    expect(
      parliamentaryMandateLine({
        type: "DEPUTE",
        civility: "Mme",
        constituency: "Val-de-Marne (10)",
        departmentCode: "94",
        title: "Députée de la 10ème circonscription",
      })
    ).toBe("Députée de la 10e circonscription · Val-de-Marne (94)");
  });

  it("écrit 1re pour la première circonscription", () => {
    expect(
      parliamentaryMandateLine({
        type: "DEPUTE",
        civility: "M.",
        constituency: "Ain (1)",
        departmentCode: "01",
        title: "Député de la 1ère circonscription",
      })
    ).toBe("Député de la 1re circonscription · Ain (01)");
  });

  it("garde le titre stocké quand la circonscription est illisible", () => {
    expect(
      parliamentaryMandateLine({
        type: "DEPUTE",
        civility: null,
        constituency: null,
        departmentCode: null,
        title: "Député",
      })
    ).toBe("Député");
  });

  it("retire la série d'un siège de sénateur", () => {
    expect(
      parliamentaryMandateLine({
        type: "SENATEUR",
        civility: "Mme",
        constituency: "Français établis hors de France (Série 2)",
        departmentCode: null,
        title: "Sénatrice Français établis hors de France (Série 2)",
      })
    ).toBe("Sénatrice · Français établis hors de France");
  });
});

describe("chamberParticipationAverage", () => {
  it("rapporte les positions exprimées à tous les sièges sur tous les scrutins", () => {
    // 10 scrutins, 577 sièges, 1 443 positions exprimées : 25 %.
    expect(chamberParticipationAverage(1443, 10, 577)).toBe(25);
  });

  it("ne donne rien sans scrutin", () => {
    expect(chamberParticipationAverage(0, 0, 577)).toBeNull();
  });
});

describe("groupAgreement", () => {
  it("compare une position exprimée à celle du groupe", () => {
    expect(groupAgreement("POUR", "POUR")).toBe("SAME");
    expect(groupAgreement("ABSTENTION", "CONTRE")).toBe("DIFFERENT");
  });

  it("ne compare ni une absence de vote, ni un non-votant, ni un groupe sans position fiable", () => {
    expect(groupAgreement(null, "POUR")).toBeNull();
    expect(groupAgreement("NON_VOTANT", "POUR")).toBeNull();
    expect(groupAgreement("POUR", null)).toBeNull();
  });
});

describe("keyTextTitle", () => {
  it("préfère le titre court du dossier, avec une majuscule", () => {
    expect(
      keyTextTitle({
        dossierShortTitle: "la protection des enfants",
        title:
          "l'ensemble du projet de loi relatif à la protection des enfants (première lecture).",
      })
    ).toBe("La protection des enfants");
  });

  it("raccourcit le titre officiel sans dossier", () => {
    expect(
      keyTextTitle({
        dossierShortTitle: null,
        title: "l'ensemble du projet de loi de finances pour 2027 (première lecture).",
      })
    ).toBe("Projet de loi de finances pour 2027");
  });
});

describe("sélection des votes sur l'ensemble d'un texte", () => {
  const isWhole = (title: string) =>
    new RegExp(WHOLE_TEXT_TITLE_PATTERN, "i").test(title) &&
    !new RegExp(PART_TITLE_PATTERN, "i").test(title);

  it("suit la portée de classifyVoteScope sur les votes finaux", () => {
    const titles = [
      "l'ensemble du projet de loi de finances pour 2026 (première lecture)",
      "l'ensemble de la proposition de loi relative à la fin de vie",
      "la première partie du projet de loi de finances pour 2026",
      "L’ensemble du projet de loi de financement de la sécurité sociale pour 2026",
    ];
    for (const title of titles) {
      expect(isWhole(title)).toBe(classifyVoteScope(title) === "WHOLE");
    }
  });
});
