import { describe, expect, it } from "vitest";
import { cantonDepartmentCode, deCanton } from "../canton-nom";
import { cantonCodeFromSegment, isCantonSegment, territoireCantonPath } from "../paths";

describe("adresse d'un canton", () => {
  it("met le nom lisible devant le code du registre", () => {
    expect(territoireCantonPath("2901", "Brest-1")).toBe("/territoires/cantons/brest-1-2901");
    expect(territoireCantonPath("97101", "Les Abymes-1")).toBe(
      "/territoires/cantons/les-abymes-1-97101"
    );
  });

  it("lit le code au bout du segment, même quand le nom finit par un chiffre", () => {
    expect(cantonCodeFromSegment("brest-1-2901")).toBe("2901");
    expect(cantonCodeFromSegment("les-abymes-1-97101")).toBe("97101");
    expect(cantonCodeFromSegment("2901")).toBe("2901");
    expect(cantonCodeFromSegment("brest-1")).toBeNull();
  });

  it("refuse un mauvais nom devant le bon code", () => {
    expect(isCantonSegment("brest-1-2901", "2901", "Brest-1")).toBe(true);
    expect(isCantonSegment("2901", "2901", "Brest-1")).toBe(true);
    expect(isCantonSegment("brest-2-2901", "2901", "Brest-1")).toBe(false);
  });
});

describe("nom d'un canton", () => {
  it("accorde la préposition avec le nom", () => {
    expect(deCanton("Brest-1")).toBe("de Brest-1");
    expect(deCanton("Auray")).toBe("d'Auray");
    expect(deCanton("Écouen")).toBe("d'Écouen");
    expect(deCanton("Le Havre-1")).toBe("du Havre-1");
    expect(deCanton("Les Sables-d'Olonne")).toBe("des Sables-d'Olonne");
    expect(deCanton("La Roche-sur-Yon-1")).toBe("de La Roche-sur-Yon-1");
  });

  it("tire le département du code, sur trois chiffres outre-mer", () => {
    expect(cantonDepartmentCode("2901")).toBe("29");
    expect(cantonDepartmentCode("97101")).toBe("971");
  });
});
