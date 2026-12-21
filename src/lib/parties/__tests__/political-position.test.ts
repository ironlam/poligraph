import { describe, expect, it } from "vitest";
import { PoliticalPosition } from "@/generated/prisma";
import { resolvePartyPosition, type CurrentPartyPosition } from "../political-position";

const fromWikidata = (position: PoliticalPosition | null): CurrentPartyPosition => ({
  politicalPosition: position,
  politicalPositionSource: position ? "wikidata" : null,
  politicalPositionOverride: false,
});

describe("resolvePartyPosition", () => {
  it("replaces a centre shown for a party Wikidata places on the left (L'Après, Place publique)", () => {
    expect(
      resolvePartyPosition(["Q164597"], "Q127413320", fromWikidata(PoliticalPosition.CENTER))
    ).toEqual({
      politicalPosition: PoliticalPosition.LEFT,
      politicalPositionSource: "wikidata",
      politicalPositionSourceUrl: "https://www.wikidata.org/wiki/Q127413320",
    });
  });

  it("keeps the current position when it is one of several stated", () => {
    expect(
      resolvePartyPosition(
        ["Q737014", "Q844072", "Q6587194"],
        "Q23731823",
        fromWikidata(PoliticalPosition.CENTER)
      )?.politicalPosition
    ).toBe(PoliticalPosition.CENTER);
  });

  it("shows none rather than choosing between several stated positions", () => {
    expect(
      resolvePartyPosition(["Q164597", "Q737014"], "Q1", fromWikidata(PoliticalPosition.RIGHT))
    ).toEqual({
      politicalPosition: null,
      politicalPositionSource: null,
      politicalPositionSourceUrl: null,
    });
    expect(resolvePartyPosition(["Q164597", "Q737014"], "Q1", null)?.politicalPosition).toBeNull();
  });

  it("removes a position that claims Wikidata when Wikidata states none", () => {
    expect(
      resolvePartyPosition([], "Q108055027", fromWikidata(PoliticalPosition.CENTER_RIGHT))
    )?.toMatchObject({ politicalPosition: null, politicalPositionSource: null });
  });

  it("leaves a manual position alone when Wikidata states none", () => {
    expect(
      resolvePartyPosition([], "Q1", {
        politicalPosition: PoliticalPosition.CENTER,
        politicalPositionSource: "manual",
        politicalPositionOverride: false,
      })
    ).toBeNull();
  });

  it("never touches an override", () => {
    expect(
      resolvePartyPosition(["Q164597"], "Q1", {
        politicalPosition: PoliticalPosition.CENTER,
        politicalPositionSource: "manual",
        politicalPositionOverride: true,
      })
    ).toBeNull();
  });

  it("ignores items it does not map, such as gauche radicale", () => {
    expect(resolvePartyPosition(["Q15141601"], "Q1", null)).toBeNull();
    expect(resolvePartyPosition(["Q15141601", "Q1129409"], "Q1", null)?.politicalPosition).toBe(
      PoliticalPosition.FAR_LEFT
    );
  });
});
