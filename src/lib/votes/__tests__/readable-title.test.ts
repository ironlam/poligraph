import { describe, expect, it } from "vitest";
import { readableOfficialTitle } from "../readable-title";

describe("readableOfficialTitle", () => {
  it("reformats the n° 10348 title", () => {
    expect(
      readableOfficialTitle(
        "l'amendement n° 72 de Mme Florence Goulet à l'article premier de la proposition de loi visant à protéger nos forêts en encadrant les coupes rases (première lecture)."
      )
    ).toEqual({
      title:
        "Amendement n° 72 de Florence Goulet à l'article premier de la proposition de loi visant à protéger nos forêts en encadrant les coupes rases",
      mention: "Première lecture",
    });
  });

  it("drops « le » before sous-amendement and « M. »", () => {
    expect(
      readableOfficialTitle(
        "le sous-amendement n° 12 de M. Bloch à l'amendement n° 7 (première lecture)"
      ).title
    ).toBe("Sous-amendement n° 12 de Bloch à l'amendement n° 7");
  });

  it("only drops the article before an amendment", () => {
    expect(
      readableOfficialTitle("l'ensemble du projet de loi de finances pour 2027 (première lecture).")
    ).toEqual({
      title: "L'ensemble du projet de loi de finances pour 2027",
      mention: "Première lecture",
    });
    expect(readableOfficialTitle("l'article 3 de la proposition de loi").title).toBe(
      "L'article 3 de la proposition de loi"
    );
  });

  it("keeps the inner « l'amendement » and every other word", () => {
    const r = readableOfficialTitle(
      "les amendements identiques n° 5 de Mme Dupont et n° 9 de M. Martin après l'article 2 (nouvelle lecture)."
    );
    expect(r.title).toBe(
      "Les amendements identiques n° 5 de Dupont et n° 9 de Martin après l'article 2"
    );
    expect(r.mention).toBe("Nouvelle lecture");
  });

  it("does not take a number reference in brackets for a mention", () => {
    expect(readableOfficialTitle("la motion de censure (n° 1234).")).toEqual({
      title: "La motion de censure (n° 1234)",
      mention: null,
    });
  });

  it("leaves a title without a final mention, drops plural civilities, keeps names starting with Mme", () => {
    expect(
      readableOfficialTitle(
        "la motion de censure déposée en application de l'article 49, alinéa 2, de la Constitution par Mmes Cyrielle Chatelain, Mathilde Panot"
      )
    ).toEqual({
      title:
        "La motion de censure déposée en application de l'article 49, alinéa 2, de la Constitution par Cyrielle Chatelain, Mathilde Panot",
      mention: null,
    });
    expect(readableOfficialTitle("Sur l'amendement de M. Mmeuniers").title).toBe(
      "Sur l'amendement de Mmeuniers"
    );
  });

  it("keeps an acronym in brackets inside the title", () => {
    expect(
      readableOfficialTitle(
        "sur l'ensemble de la proposition de loi relative à la compétence (GEMAPI)"
      )
    ).toEqual({
      title: "Sur l'ensemble de la proposition de loi relative à la compétence (GEMAPI)",
      mention: null,
    });
    expect(readableOfficialTitle("l'article 2 (seconde délibération).").mention).toBe(
      "Seconde délibération"
    );
  });

  it("decodes the entities left in Sénat titles", () => {
    expect(
      readableOfficialTitle(
        "sur les crédits de la mission &laquo; Santé &raquo; de MM. Durand et Petit"
      ).title
    ).toBe("Sur les crédits de la mission « Santé » de Durand et Petit");
  });
});
