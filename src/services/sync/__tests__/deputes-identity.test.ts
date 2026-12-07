import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));

import { isSameLastName } from "../deputes";

describe("isSameLastName", () => {
  it("matches the same name, accents and case aside", () => {
    expect(isSameLastName("Keloua Hachi", "keloua hachi")).toBe(true);
    expect(isSameLastName("Lefèvre", "Lefevre")).toBe(true);
  });

  it("matches a name extended by a hyphenated part, in both directions", () => {
    expect(isSameLastName("Duizidou", "Duizidou-Agest")).toBe(true);
    expect(isSameLastName("Duizidou-Agest", "Duizidou")).toBe(true);
  });

  it("does not match a name that only starts with the other", () => {
    expect(isSameLastName("Martin", "Martinez")).toBe(false);
    expect(isSameLastName("Petit", "Petit Jean")).toBe(false);
    expect(isSameLastName("", "Martin")).toBe(false);
  });
});
