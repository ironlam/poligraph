import { describe, expect, it } from "vitest";
import { canBatchNoChange } from "../batch";

const today = new Date("2027-01-02T00:00:00Z");
const due = {
  active: true,
  nextReviewAt: new Date("2026-12-20T00:00:00Z"),
  dueReason: "CADENCE" as const,
  dateOrigin: "CADENCE" as const,
  flaggedReason: null,
  hasPendingProposal: false,
  today,
};

describe("canBatchNoChange", () => {
  it("accepts a routine review that fell due, including on its day", () => {
    expect(canBatchNoChange(due)).toBe(true);
    expect(canBatchNoChange({ ...due, nextReviewAt: today })).toBe(true);
    expect(canBatchNoChange({ ...due, dueReason: "DELAI_RECOURS" })).toBe(true);
  });

  it("keeps one by one what carries information", () => {
    expect(canBatchNoChange({ ...due, flaggedReason: "SIGNAL" })).toBe(false);
    expect(canBatchNoChange({ ...due, flaggedReason: "GARDE_FOU" })).toBe(false);
    expect(canBatchNoChange({ ...due, dueReason: "DELIBERE" })).toBe(false);
    expect(canBatchNoChange({ ...due, dueReason: "AUDIENCE" })).toBe(false);
    expect(canBatchNoChange({ ...due, dueReason: "MANUEL" })).toBe(false);
    expect(canBatchNoChange({ ...due, hasPendingProposal: true })).toBe(false);
    expect(canBatchNoChange({ ...due, dateOrigin: "HUMAN" })).toBe(false);
  });

  it("refuses a review not yet due or an inactive follow-up", () => {
    expect(canBatchNoChange({ ...due, nextReviewAt: new Date("2027-01-03T00:00:00Z") })).toBe(
      false
    );
    expect(canBatchNoChange({ ...due, active: false })).toBe(false);
  });
});
