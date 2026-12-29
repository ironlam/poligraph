import { describe, expect, it } from "vitest";
import {
  diffAffair,
  diffMandate,
  importMandateKey,
  isKnownSource,
  matchAffair,
  partialDateString,
  storedMandateKey,
  type StoredAffair,
  type StoredMandate,
} from "../diff";
import type { FicheImport, FicheImportAffair } from "../schema";

const stored: StoredMandate = {
  id: "m_1",
  type: "MAIRE_ARRONDISSEMENT",
  title: "Maire du 3e arrondissement de Paris",
  institution: "Mairie du 3e arrondissement",
  departmentCode: null,
  startDate: new Date("1995-07-03T00:00:00Z"),
  endDate: new Date("2020-07-11T00:00:00Z"),
  endDatePrecision: "DAY",
  isCurrent: false,
  officialUrl: null,
  updatedAt: new Date(),
  localData: { communeId: "75056", regionCode: null, epciSiren: null },
};

const imported = {
  type: "MAIRE_ARRONDISSEMENT",
  title: "Maire du 3e arrondissement de Paris",
  institution: "Mairie du 3e arrondissement",
  communeId: "75056",
  startDate: "1995-07-03",
  endDate: "2020-07-11",
  isCurrent: false,
  sourceUrl: "https://www.lemonde.fr/a",
} as FicheImport["mandates"][number];

describe("diff de l'import", () => {
  it("reconnaît un mandat par type, territoire et date de début", () => {
    expect(importMandateKey(imported)).toBe(storedMandateKey(stored));
    expect(importMandateKey({ ...imported, communeId: "13055" })).not.toBe(
      storedMandateKey(stored)
    );
  });

  it("ne voit aucune différence sur un mandat identique, et lit la fin à sa précision", () => {
    expect(diffMandate(stored, imported)).toEqual([]);
    const yearOnly = { ...stored, endDate: new Date("2020-01-01T00:00:00Z") };
    expect(
      diffMandate({ ...yearOnly, endDatePrecision: "YEAR" }, { ...imported, endDate: "2020" })
    ).toEqual([]);
    expect(diffMandate(stored, { ...imported, endDate: "2020" })).toEqual([
      { field: "endDate", before: "2020-07-11", after: "2020" },
    ]);
  });

  it("ignore un champ d'affaire absent du JSON, compare les dates au jour", () => {
    const affair = {
      id: "aff_1",
      title: "Procès",
      status: "RENVOI_TRIBUNAL",
      factsDate: new Date("2019-01-01T00:00:00Z"),
      court: null,
    } as unknown as StoredAffair;
    const input = {
      title: "Procès",
      status: "CONDAMNATION_PREMIERE_INSTANCE",
      factsDate: "2019-01-01",
    } as unknown as FicheImportAffair;
    expect(diffAffair(affair, input)).toEqual([
      { field: "status", before: "RENVOI_TRIBUNAL", after: "CONDAMNATION_PREMIERE_INSTANCE" },
    ]);
  });

  it("retrouve une affaire par référence, sinon par titre sans accents ni casse", () => {
    const rows = [{ id: "a", publicId: "AF-000001", slug: "x-proces", title: "Procès de l'été" }];
    expect(matchAffair({ existing: "af-000001", title: "autre" }, rows)).toEqual({
      match: rows[0],
      by: "reference",
    });
    expect(matchAffair({ title: "  PROCES de l'ete " }, rows).by).toBe("title");
    expect(matchAffair({ existing: "AF-000002", title: "Procès de l'été" }, rows).match).toBeNull();
  });

  it("reconnaît une source déjà enregistrée malgré une URL écrite autrement", () => {
    expect(isKnownSource("https://www.lemonde.fr/a/", ["https://www.lemonde.fr/a"])).toBe(true);
    expect(isKnownSource("https://www.lemonde.fr/b", ["https://www.lemonde.fr/a"])).toBe(false);
  });

  it("écrit une date partielle à sa précision", () => {
    const d = new Date("2001-03-25T00:00:00Z");
    expect(partialDateString(d, "YEAR")).toBe("2001");
    expect(partialDateString(d, "MONTH")).toBe("2001-03");
    expect(partialDateString(null)).toBe("∅");
  });
});
