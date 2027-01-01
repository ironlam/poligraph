import { describe, expect, it } from "vitest";
import { decideSpeakingTimeLink, politicianSpeakingTimeKey } from "./link";
import { speakingTimePersonKey } from "./parse";

const profiles = new Map([
  ["philippe-brun-1", "id-1"],
  ["philippe-brun-2", "id-2"],
]);

describe("politicianSpeakingTimeKey", () => {
  it("compare une fiche au libellé « NOM Prénom » de l'Arcom", () => {
    expect(politicianSpeakingTimeKey({ lastName: "Le Pen", firstName: "Marine" })).toBe(
      speakingTimePersonKey("LE PEN Marine")
    );
  });
});

describe("decideSpeakingTimeLink", () => {
  it("rattache un nom porté par une seule fiche", () => {
    expect(decideSpeakingTimeLink("x", [{ id: "a", slug: "a" }], {}, profiles)).toEqual({
      politicianId: "a",
      status: "AUTO",
    });
  });

  it("ne rattache rien quand plusieurs fiches portent le nom", () => {
    const candidates = [
      { id: "id-1", slug: "philippe-brun-1" },
      { id: "id-2", slug: "philippe-brun-2" },
    ];
    expect(decideSpeakingTimeLink("brun philippe", candidates, {}, profiles)).toEqual({
      politicianId: null,
      status: "AMBIGUOUS",
    });
  });

  it("ne rattache rien sans fiche", () => {
    expect(decideSpeakingTimeLink("x", [], {}, profiles).status).toBe("NONE");
  });

  it("applique une correction relue, y compris pour écarter un nom", () => {
    const candidates = [
      { id: "id-1", slug: "philippe-brun-1" },
      { id: "id-2", slug: "philippe-brun-2" },
    ];
    expect(
      decideSpeakingTimeLink(
        "brun philippe",
        candidates,
        { "brun philippe": "philippe-brun-2" },
        profiles
      )
    ).toEqual({ politicianId: "id-2", status: "OVERRIDE" });
    expect(decideSpeakingTimeLink("x", [{ id: "a", slug: "a" }], { x: null }, profiles)).toEqual({
      politicianId: null,
      status: "OVERRIDE",
    });
  });
});
