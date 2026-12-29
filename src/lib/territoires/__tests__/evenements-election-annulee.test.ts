import { describe, expect, it } from "vitest";
import { parseEvenementPayload, phraseEvenement } from "../evenements";

describe("ELECTION_ANNULEE", () => {
  const payload = {
    electionLabel: "Municipales 2026",
    juridiction: "Tribunal administratif de Lille",
    definitive: false,
    partielle: null,
  };

  it("se lit et se rend en une phrase sans article à accorder", () => {
    const evenement = parseEvenementPayload("ELECTION_ANNULEE", payload);
    expect(evenement).not.toBeNull();
    expect(phraseEvenement(evenement!)).toBe(
      "Municipales 2026 : élection annulée (Tribunal administratif de Lille)."
    );
  });

  it("n'affiche pas un contenu qui ne suit pas son schéma", () => {
    expect(parseEvenementPayload("ELECTION_ANNULEE", { ...payload, definitive: "oui" })).toBeNull();
    expect(
      parseEvenementPayload("ELECTION_ANNULEE", { ...payload, partielle: "6 déc." })
    ).toBeNull();
    expect(parseEvenementPayload("ELECTION_ANNULEE", { ...payload, extra: 1 })).toBeNull();
  });
});

describe("DELEGATION_SPECIALE", () => {
  const payload = { president: "Jeanne Martin", partielle: null };

  it("se rend sans nommer de maire", () => {
    const evenement = parseEvenementPayload("DELEGATION_SPECIALE", payload);
    expect(evenement).not.toBeNull();
    expect(phraseEvenement(evenement!)).toBe(
      "Une délégation spéciale nommée par le préfet administre la commune."
    );
  });

  it("refuse un contenu hors schéma", () => {
    expect(
      parseEvenementPayload("DELEGATION_SPECIALE", { ...payload, partielle: "mars" })
    ).toBeNull();
    expect(parseEvenementPayload("DELEGATION_SPECIALE", { ...payload, maire: "x" })).toBeNull();
  });
});
