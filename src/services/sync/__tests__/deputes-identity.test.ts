import { beforeEach, describe, expect, it, vi } from "vitest";

const { findFirst, findMany } = vi.hoisted(() => ({ findFirst: vi.fn(), findMany: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { politician: { findFirst, findMany } } }));

import { findExistingDeputy, isSameLastName } from "../deputes";
import type { DeputeCSV } from "../types";

const dep = { id: "PA642905", prenom: "David", nom: "Duizidou-Agest" } as DeputeCSV;
const born = new Date("1967-12-05");
const row = (id: string, lastName: string) => ({ id, lastName, fullName: `David ${lastName}` });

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

describe("findExistingDeputy", () => {
  beforeEach(() => {
    findFirst.mockReset().mockResolvedValue(null);
    findMany.mockReset().mockResolvedValue([]);
  });

  it("takes the official identifier first, and stops at the first hit", async () => {
    findFirst.mockImplementation(async ({ where }) =>
      "officialId" in where ? row("by-official-id", "Duizidou-Agest") : row("other", "X")
    );
    const found = await findExistingDeputy(dep, born);
    expect(found?.id).toBe("by-official-id");
    expect(findFirst).toHaveBeenCalledTimes(1);
    expect(findMany).not.toHaveBeenCalled();
  });

  it("then the AN external identifier, never the slug", async () => {
    findFirst.mockImplementation(async ({ where }) =>
      "externalIds" in where ? row("by-external-id", "Duizidou-Agest") : null
    );
    expect((await findExistingDeputy(dep, born))?.id).toBe("by-external-id");
    const keys = findFirst.mock.calls.map(([args]) => Object.keys(args.where)[0]);
    expect(keys).toEqual(["officialId", "externalIds"]);
  });

  it("looks for an identity only among rows with no AN identifier, birth date within a day", async () => {
    findMany.mockResolvedValue([row("wikidata-row", "Duizidou")]);
    const found = await findExistingDeputy(dep, born);
    expect(found?.id).toBe("wikidata-row");

    const where = findMany.mock.calls[0]![0].where;
    expect(where.officialId).toBeNull();
    expect(where.externalIds).toEqual({ none: { source: "ASSEMBLEE_NATIONALE" } });
    expect(where.birthDate.gte.toISOString()).toBe("1967-12-04T00:00:00.000Z");
    expect(where.birthDate.lte.toISOString()).toBe("1967-12-06T00:00:00.000Z");
  });

  it("matches no one when two rows qualify, or when the last name differs", async () => {
    findMany.mockResolvedValue([row("a", "Duizidou"), row("b", "Duizidou-Agest")]);
    expect(await findExistingDeputy(dep, born)).toBeNull();

    findMany.mockResolvedValue([row("c", "Duizi")]);
    expect(await findExistingDeputy(dep, born)).toBeNull();
  });

  it("never takes a homonym that only shares the name (a mayor holding the slug)", async () => {
    findMany.mockResolvedValue([]);
    expect(await findExistingDeputy(dep, born)).toBeNull();
    for (const [args] of findFirst.mock.calls) expect(args.where).not.toHaveProperty("slug");
  });

  it("skips the identity step without a birth date", async () => {
    expect(await findExistingDeputy(dep, null)).toBeNull();
    expect(findMany).not.toHaveBeenCalled();
  });
});
