import { describe, expect, it } from "vitest";
import { getAffairContentDates } from "../content-dates";

const june = new Date("2026-06-05T10:00:00Z");
const november = new Date("2026-11-30T14:00:00Z");
const affair = { createdAt: june, verifiedAt: june, updatedAt: june, events: [] };
const event = {
  status: "PUBLISHED",
  publishedAt: november,
  createdAt: november,
  updatedAt: november,
  date: new Date("2027-01-01"),
};

describe("getAffairContentDates", () => {
  it("date une fiche validée en juin de la publication de son étape en novembre", () => {
    expect(getAffairContentDates({ ...affair, events: [event] })).toEqual({
      publishedAt: june,
      modifiedAt: november,
    });
    expect(affair.verifiedAt).toEqual(june);
  });

  it("ignore les étapes privées et les dates judiciaires futures", () => {
    expect(
      getAffairContentDates({ ...affair, events: [{ ...event, status: "DRAFT" }] }).modifiedAt
    ).toEqual(june);
    expect(getAffairContentDates({ ...affair, events: [event] }).modifiedAt).toEqual(november);
  });

  it("prend les corrections d'une étape publiée et les anciens imports sans publishedAt", () => {
    expect(
      getAffairContentDates({ ...affair, events: [{ ...event, publishedAt: null }] }).modifiedAt
    ).toEqual(november);
    expect(
      getAffairContentDates({
        ...affair,
        events: [{ ...event, publishedAt: june, createdAt: june }],
      }).modifiedAt
    ).toEqual(november);
  });

  it("conserve la date d'un retrait même quand l'étape n'est plus publique", () => {
    expect(getAffairContentDates({ ...affair, updatedAt: november }).modifiedAt).toEqual(november);
  });

  it("utilise createdAt pour une publication historique sans validation datée", () => {
    expect(getAffairContentDates({ ...affair, verifiedAt: null }).publishedAt).toEqual(june);
  });
});
