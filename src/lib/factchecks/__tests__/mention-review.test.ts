import { describe, expect, it } from "vitest";
import {
  CONFIRMED_MENTION_WHERE,
  MENTION_TO_REVIEW_WHERE,
  getConfirmedMentionSqlWhere,
  needsMentionReview,
} from "../mention-review";

describe("needsMentionReview", () => {
  it("demande une validation pour un nom de famille seul", () => {
    expect(needsMentionReview({ fullNameMatch: false, reviewedAt: null })).toBe(true);
  });

  it("ne demande rien pour un nom complet", () => {
    expect(needsMentionReview({ fullNameMatch: true, reviewedAt: null })).toBe(false);
  });

  it("ne demande plus rien une fois validée", () => {
    expect(needsMentionReview({ fullNameMatch: false, reviewedAt: new Date() })).toBe(false);
  });
});

describe("filtres Prisma et SQL", () => {
  it("les deux filtres Prisma sont exactement complémentaires", () => {
    expect(CONFIRMED_MENTION_WHERE).toEqual({
      OR: [{ reviewedAt: { not: null } }, { fullNameMatch: true }],
    });
    expect(MENTION_TO_REVIEW_WHERE).toEqual({ reviewedAt: null, fullNameMatch: false });
  });

  it("le filtre SQL suit la même règle sur l'alias demandé", () => {
    for (const alias of ["f", "m"] as const) {
      const sql = getConfirmedMentionSqlWhere(alias).sql;
      expect(sql).toContain(`${alias}."reviewedAt" IS NOT NULL`);
      expect(sql).toContain(`${alias}."fullNameMatch"`);
      expect(sql).not.toContain("matchedName");
    }
  });
});
