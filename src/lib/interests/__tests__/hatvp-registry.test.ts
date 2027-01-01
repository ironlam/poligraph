import { describe, expect, it } from "vitest";
import {
  assertRegistryShape,
  parseHatvpDate,
  toRegistryOrganization,
} from "@/lib/interests/hatvp-registry";

describe("parseHatvpDate", () => {
  it("reads the formats of the directory", () => {
    expect(parseHatvpDate("15/03/2024 à 15:58:39")?.toISOString()).toBe("2024-03-15T15:58:39.000Z");
    expect(parseHatvpDate("01-01-2026")?.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(parseHatvpDate("")).toBeNull();
    expect(parseHatvpDate("demain")).toBeNull();
  });
});

describe("toRegistryOrganization", () => {
  it("keeps the organisation and its activities, nothing about people", () => {
    const org = toRegistryOrganization({
      identifiantNational: "775663438",
      typeIdentifiantNational: "SIREN",
      denomination: " FNSEA ",
      categorieOrganisation: { label: "Organisation professionnelle" },
      datePremierePublication: "01/07/2017",
      dirigeants: [{ nom: "X" }],
      exercices: [
        {
          publicationCourante: {
            dateDebut: "01-01-2025",
            dateFin: "31-12-2025",
            activites: [
              {
                publicationCourante: {
                  identifiantFiche: "F1",
                  objet: " PLF 2026 ",
                  publicationDate: "15/03/2025 à 10:00:00",
                },
              },
            ],
          },
        },
      ],
    });
    expect(org).toMatchObject({
      nationalIdType: "SIREN",
      nationalId: "775663438",
      name: "FNSEA",
      category: "Organisation professionnelle",
    });
    expect(org?.activities).toEqual([
      expect.objectContaining({ ficheId: "F1", object: "PLF 2026" }),
    ]);
    expect(JSON.stringify(org)).not.toContain("dirigeants");
  });

  it("refuses an entry without identifier", () => {
    expect(toRegistryOrganization({ denomination: "X" })).toBeNull();
  });
});

describe("assertRegistryShape", () => {
  it("accepts a normal run", () => {
    expect(() => assertRegistryShape(3983, 2, 3980, 20)).not.toThrow();
  });
  it("stops on a truncated file, a reshaped file or a mass disappearance", () => {
    expect(() => assertRegistryShape(500, 0, 3980, 0)).toThrow(/incomplet/);
    expect(() => assertRegistryShape(3983, 400, 3980, 0)).toThrow(/forme/);
    expect(() => assertRegistryShape(3983, 0, 3980, 300)).toThrow(/disparues/);
  });
});
