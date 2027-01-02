import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));

const { matchMember } = await import("@/services/interests/sync-deports");

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("matchMember", () => {
  const members = [
    { politicianId: "a", fullName: "Jean Exemple", start: d("2022-06-22"), end: null },
    {
      politicianId: "b",
      fullName: "Marie-Hélène Test",
      start: d("2017-06-21"),
      end: d("2022-06-21"),
    },
    { politicianId: "c", fullName: "Paul Homonyme", start: d("2024-07-18"), end: null },
    { politicianId: "d", fullName: "Paul Homonyme", start: d("2024-07-18"), end: null },
  ];

  it("ties the line to the one member in office that day", () => {
    expect(matchMember(members, "JEAN EXEMPLE", d("2026-01-30"))).toBe("a");
    expect(matchMember(members, "Marie Helene Test", d("2020-01-01"))).toBe("b");
  });

  it("ties nothing outside the mandate or between homonyms", () => {
    expect(matchMember(members, "Marie-Hélène Test", d("2023-01-01"))).toBeNull();
    expect(matchMember(members, "Paul Homonyme", d("2025-01-01"))).toBeNull();
    expect(matchMember(members, "Inconnu", d("2025-01-01"))).toBeNull();
  });
});
