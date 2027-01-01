import { describe, expect, it } from "vitest";
import {
  nameTokens,
  parseBirthDate,
  pickMatchIndex,
  scoreCandidate,
  type ReconcileCandidate,
} from "../score";

function candidate(overrides: Partial<ReconcileCandidate> = {}): ReconcileCandidate {
  return { fullName: "Olivier Faure", birthDate: null, departmentCodes: [], ...overrides };
}

describe("scoreCandidate", () => {
  it.each(["Olivier Faure", "FAURE Olivier", "olivier  faure", "Faure, Olivier"])(
    "tient « %s » pour le nom exact, quel que soit l'ordre ou la casse",
    (query) => {
      expect(scoreCandidate(nameTokens(query), candidate(), {}).nameKind).toBe("exact");
    }
  );

  it("ignore les accents et les traits d'union", () => {
    const result = scoreCandidate(
      nameTokens("Valerie Rabault"),
      candidate({ fullName: "Valérie Rabault" }),
      {}
    );
    expect(result.nameKind).toBe("exact");
    expect(
      scoreCandidate(
        nameTokens("Melenchon Jean Luc"),
        candidate({ fullName: "Jean-Luc Mélenchon" }),
        {}
      ).nameKind
    ).toBe("exact");
  });

  it("classe un nom seul ou un prénom en trop comme partiel", () => {
    expect(scoreCandidate(nameTokens("Faure"), candidate(), {}).nameKind).toBe("partial");
    expect(scoreCandidate(nameTokens("Olivier Jean Faure"), candidate(), {}).nameKind).toBe(
      "partial"
    );
  });

  it("classe un nom approchant sous un nom partiel", () => {
    const approximate = scoreCandidate(nameTokens("Olivier Faur"), candidate(), {});
    expect(approximate.nameKind).toBe("approximate");
    expect(approximate.score).toBeLessThan(
      scoreCandidate(nameTokens("Faure"), candidate(), {}).score
    );
  });

  it("récompense la date de naissance à un jour près et sanctionne une date contraire", () => {
    const born = candidate({ birthDate: new Date("1968-08-18") });
    const same = scoreCandidate(nameTokens("Olivier Faure"), born, {
      birthDate: new Date("1968-08-19"),
    });
    const other = scoreCandidate(nameTokens("Olivier Faure"), born, {
      birthDate: new Date("1974-03-02"),
    });

    expect(same).toMatchObject({ score: 95, birthDateMatches: true, birthDateConflicts: false });
    expect(other).toMatchObject({ score: 35, birthDateMatches: false, birthDateConflicts: true });
  });

  it("laisse le département départager deux homonymes sans être écrasé par le plafond", () => {
    const here = scoreCandidate(
      nameTokens("Olivier Faure"),
      candidate({ departmentCodes: ["77"] }),
      {
        department: "77",
      }
    );
    const elsewhere = scoreCandidate(
      nameTokens("Olivier Faure"),
      candidate({ departmentCodes: ["07"] }),
      { department: "77" }
    );

    expect(here.score).toBeGreaterThan(elsewhere.score);
    expect(elsewhere.score).toBe(85);
  });

  it("compare tous les mots, au-delà des plafonds de la recherche", () => {
    const result = scoreCandidate(
      nameTokens("Jean Louis Marie Pierre Paul Martin Durand"),
      candidate({ fullName: "Jean Louis Marie Pierre Paul Martin" }),
      {}
    );
    expect(result.nameKind).toBe("partial");
  });
});

describe("pickMatchIndex", () => {
  const exact = scoreCandidate(nameTokens("Olivier Faure"), candidate(), {});

  it("retient la seule fiche au nom exact", () => {
    const partial = scoreCandidate(
      nameTokens("Olivier Faure"),
      candidate({ fullName: "Olivier Faure-Dupont" }),
      {}
    );
    expect(pickMatchIndex([exact, partial])).toBe(0);
  });

  it("ne retient aucun de deux homonymes que rien ne départage", () => {
    expect(pickMatchIndex([exact, exact])).toBeNull();
  });

  it("retient l'homonyme que la date de naissance désigne, même s'il est listé en second", () => {
    const hints = { birthDate: new Date("1974-03-02") };
    const scores = [
      scoreCandidate(
        nameTokens("Olivier Faure"),
        candidate({ birthDate: new Date("1968-08-18") }),
        hints
      ),
      scoreCandidate(
        nameTokens("Olivier Faure"),
        candidate({ birthDate: new Date("1974-03-02") }),
        hints
      ),
    ];
    expect(pickMatchIndex(scores)).toBe(1);
  });

  it("ne retient pas une fiche seule dont la date de naissance contredit le fichier", () => {
    const conflict = scoreCandidate(
      nameTokens("Olivier Faure"),
      candidate({ birthDate: new Date("1968-08-18") }),
      { birthDate: new Date("1990-01-01") }
    );
    expect(pickMatchIndex([conflict])).toBeNull();
  });

  it("retient un nom partiel seulement si la date de naissance le confirme", () => {
    const born = candidate({ birthDate: new Date("1968-08-18") });
    const confirmed = scoreCandidate(nameTokens("Faure"), born, {
      birthDate: new Date("1968-08-18"),
    });
    const bare = scoreCandidate(nameTokens("Faure"), born, {});

    expect(pickMatchIndex([confirmed])).toBe(0);
    expect(pickMatchIndex([bare])).toBeNull();
  });

  it("laisse le département départager deux homonymes nés le même jour", () => {
    const hints = { birthDate: new Date("1968-08-18"), department: "77" };
    const born = new Date("1968-08-18");
    const scores = [
      scoreCandidate(
        nameTokens("Olivier Faure"),
        candidate({ birthDate: born, departmentCodes: ["07"] }),
        hints
      ),
      scoreCandidate(
        nameTokens("Olivier Faure"),
        candidate({ birthDate: born, departmentCodes: ["77"] }),
        hints
      ),
    ];
    expect(pickMatchIndex(scores)).toBe(1);
  });

  it("ne retient jamais un nom seulement approchant", () => {
    expect(
      pickMatchIndex([scoreCandidate(nameTokens("Olivier Faur"), candidate(), {})])
    ).toBeNull();
    expect(pickMatchIndex([])).toBeNull();
  });
});

describe("parseBirthDate", () => {
  it("lit un jour ISO qui existe et écarte le reste", () => {
    expect(parseBirthDate("1968-08-18")?.toISOString()).toBe("1968-08-18T00:00:00.000Z");
    expect(parseBirthDate("pas une date")).toBeNull();
    expect(parseBirthDate("1968")).toBeNull();
    expect(parseBirthDate("1968-02-30")).toBeNull();
    expect(parseBirthDate("18/08/1968")).toBeNull();
    expect(parseBirthDate(undefined)).toBeNull();
  });
});
