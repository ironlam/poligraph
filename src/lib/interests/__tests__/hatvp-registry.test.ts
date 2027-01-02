import { describe, expect, it } from "vitest";
import {
  assertRegistryShape,
  isUndisclosedOrganizationName,
  organizationDisplayName,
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

  it("refuses an entry whose activities key is gone", () => {
    expect(
      toRegistryOrganization({
        identifiantNational: "1",
        typeIdentifiantNational: "SIREN",
        denomination: "X",
      })
    ).toBeNull();
  });

  it("refuses an entry without identifier", () => {
    expect(toRegistryOrganization({ denomination: "X" })).toBeNull();
  });
});

const shape = (over: Partial<Parameters<typeof assertRegistryShape>[0]>) =>
  assertRegistryShape({
    seen: 3983,
    invalid: 2,
    activities: 113_631,
    known: 3980,
    gone: 20,
    ...over,
  });

describe("assertRegistryShape", () => {
  it("accepts a normal run", () => {
    expect(() => shape({})).not.toThrow();
  });
  it("stops on a truncated file, a reshaped file or a mass disappearance", () => {
    expect(() => shape({ seen: 500 })).toThrow(/incomplet/);
    expect(() => shape({ invalid: 400 })).toThrow(/illisibles/);
    expect(() => shape({ activities: 0 })).toThrow(/actions lues/);
    expect(() => shape({ gone: 300 })).toThrow(/disparues/);
  });
});

describe("organizationDisplayName", () => {
  it("keeps a published name", () => {
    expect(organizationDisplayName("ACCOR", "Société commerciale")).toBe("ACCOR");
    expect(isUndisclosedOrganizationName("[ND] Conseil")).toBe(false);
  });

  it("labels a name withheld by the Sirene register", () => {
    expect(isUndisclosedOrganizationName("[ND] [ND]")).toBe(true);
    expect(isUndisclosedOrganizationName(" [ND] ")).toBe(true);
    expect(organizationDisplayName("[ND] [ND]", "Travailleur indépendant")).toBe(
      "Travailleur indépendant (nom non diffusé)"
    );
    expect(organizationDisplayName("[ND]", null)).toBe("Nom non diffusé");
  });
});
