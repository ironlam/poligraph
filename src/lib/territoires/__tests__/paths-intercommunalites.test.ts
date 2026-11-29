import { describe, expect, it } from "vitest";
import {
  intercommunaliteSirenFromSegment,
  isIntercommunaliteSegment,
  territoireIntercommunalitePath,
} from "@/lib/territoires/paths";

describe("adresse d'une intercommunalité", () => {
  it("écrit le nom devant le SIREN, sans accent ni apostrophe", () => {
    expect(territoireIntercommunalitePath("242900314", "Brest Métropole")).toBe(
      "/territoires/intercommunalites/brest-metropole-242900314"
    );
    expect(
      territoireIntercommunalitePath("200096956", "Communauté d'agglomération Agglomération d'Agen")
    ).toBe(
      "/territoires/intercommunalites/communaute-d-agglomeration-agglomeration-d-agen-200096956"
    );
  });

  it("lit le SIREN d'une adresse lisible ou nue, rien d'autre", () => {
    expect(intercommunaliteSirenFromSegment("brest-metropole-242900314")).toBe("242900314");
    expect(intercommunaliteSirenFromSegment("242900314")).toBe("242900314");
    expect(intercommunaliteSirenFromSegment("brest-29019")).toBeNull();
    expect(intercommunaliteSirenFromSegment("brest-metropole-2429003140")).toBeNull();
  });

  it("refuse un autre nom devant le bon SIREN", () => {
    expect(
      isIntercommunaliteSegment("brest-metropole-242900314", "242900314", "Brest Métropole")
    ).toBe(true);
    expect(isIntercommunaliteSegment("242900314", "242900314", "Brest Métropole")).toBe(true);
    expect(isIntercommunaliteSegment("quimper-242900314", "242900314", "Brest Métropole")).toBe(
      false
    );
  });
});
