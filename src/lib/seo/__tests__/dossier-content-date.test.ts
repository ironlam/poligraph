import { describe, expect, it } from "vitest";
import { dossierContentDate } from "../dossier-content-date";
const date = (value: string) => new Date(value);
const dossier = {
  filingDate: date("2024-01-01"),
  adoptionDate: null,
  summaryDate: null,
  timeline: null,
};
describe("dossier content dates", () => {
  it("ignores sync rotation and takes the newest visible event, including nested acts", () => {
    const row = {
      ...dossier,
      updatedAt: date("2030-01-01"),
      timeline: [{ date: "2024-02-01", children: [{ date: "2024-05-01" }] }],
      summaryDate: date("2024-03-01"),
    };
    expect(dossierContentDate(row, date("2024-04-01"))).toEqual(date("2024-05-01"));
    expect(dossierContentDate(row, date("2024-06-01"))).toEqual(date("2024-06-01"));
    expect(dossierContentDate({ ...row, adoptionDate: date("2024-07-01") }, null)).toEqual(
      date("2024-07-01")
    );
  });
  it("ignores malformed JSON and omits lastmod without a dated event", () => {
    expect(
      dossierContentDate(
        { ...dossier, timeline: [null, "bad", { date: "bad", children: {} }] },
        null
      )
    ).toEqual(dossier.filingDate);
    expect(dossierContentDate({ ...dossier, filingDate: null }, null)).toBeUndefined();
  });
});
