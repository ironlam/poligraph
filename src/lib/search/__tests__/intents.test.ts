import { describe, expect, it } from "vitest";
import { detectSearchIntent } from "../intents";

describe("detectSearchIntent", () => {
  it("reconnaît la liste des candidats", () => {
    for (const q of [
      "candidats",
      "Candidats 2027",
      "candidat présidentielle",
      "présidentielle 2027",
    ]) {
      expect(detectSearchIntent(q)).toEqual({ kind: "candidates" });
    }
  });

  it("reconnaît un programme suivi d'un nom", () => {
    expect(detectSearchIntent("programme Bardella")).toEqual({
      kind: "programme",
      name: "bardella",
    });
    expect(detectSearchIntent("mesures de Jean-Luc Mélenchon")).toEqual({
      kind: "programme",
      name: "jean luc melenchon",
    });
  });

  it("reconnaît les condamnations d'un parti, dans les deux ordres", () => {
    expect(detectSearchIntent("condamnés RN")).toEqual({ kind: "convictions", party: "rn" });
    expect(detectSearchIntent("élus LR condamnés")).toEqual({ kind: "convictions", party: "lr" });
    expect(detectSearchIntent("condamnations du parti socialiste")).toEqual({
      kind: "convictions",
      party: "parti socialiste",
    });
  });

  it("garde les mots qui appartiennent au nom du parti", () => {
    expect(detectSearchIntent("condamnés La République en marche")).toEqual({
      kind: "convictions",
      party: "la republique en marche",
    });
    expect(detectSearchIntent("élus de Debout la France condamnés")).toEqual({
      kind: "convictions",
      party: "debout la france",
    });
    expect(detectSearchIntent("condamnés des Républicains")).toEqual({
      kind: "convictions",
      party: "republicains",
    });
  });

  it("laisse passer une recherche ordinaire", () => {
    expect(detectSearchIntent("bardella")).toBeNull();
    expect(detectSearchIntent("programme")).toBeNull();
    expect(detectSearchIntent("condamnés")).toBeNull();
    expect(detectSearchIntent("candidature municipale")).toBeNull();
  });
});
