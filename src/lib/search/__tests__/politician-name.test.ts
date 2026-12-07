import { describe, expect, it, vi } from "vitest";

const { queryRaw } = vi.hoisted(() => ({ queryRaw: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { $queryRaw: queryRaw } }));

import {
  lexicalNameSql,
  lexicalNameWhere,
  nameQueryTokens,
  normalizeNameQuery,
  orderByIds,
  searchPoliticianIdsByName,
} from "../politician-name";

describe("normalizeNameQuery", () => {
  it("plie accents, casse, tirets et apostrophes comme la colonne indexée", () => {
    expect(normalizeNameQuery("Jean-Luc Mélenchon")).toBe("jean luc melenchon");
    expect(normalizeNameQuery("  D'Arc   Œdipe ")).toBe("d arc oedipe");
    expect(normalizeNameQuery("%_%")).toBe("");
  });
});

describe("nameQueryTokens", () => {
  it("dédoublonne et borne le nombre de mots", () => {
    expect(nameQueryTokens("le pen le pen")).toEqual(["le", "pen"]);
    expect(nameQueryTokens("a b c d e f g h")).toHaveLength(6);
  });
});

describe("lexicalNameSql", () => {
  it("exige chaque mot, dans n'importe quel ordre, et passe les motifs en paramètres", () => {
    const { where, rank } = lexicalNameSql("melenchon jean", ["melenchon", "jean"]);
    expect(where.sql).toBe('(p."searchName" LIKE ? AND p."searchName" LIKE ?)');
    expect(where.values).toEqual(["%melenchon%", "%jean%"]);
    expect(rank.values).toEqual([
      "melenchon jean%",
      "melenchon%",
      "% melenchon%",
      "jean%",
      "% jean%",
    ]);
  });

  it("n'accepte un mot de trois lettres qu'au début d'un mot du nom", () => {
    const { where } = lexicalNameSql("lfi", ["lfi"]);
    expect(where.sql).toBe('((p."searchName" LIKE ? OR p."searchName" LIKE ?))');
    expect(where.values).toEqual(["lfi%", "% lfi%"]);
  });
});

describe("lexicalNameWhere", () => {
  it("donne un filtre Prisma sans plafond d'ids, un mot normalisé par condition", () => {
    expect(lexicalNameWhere("Mélenchon Jean-Luc")).toEqual({
      AND: [
        { searchName: { contains: "melenchon" } },
        { searchName: { contains: "jean" } },
        { OR: [{ searchName: { startsWith: "luc" } }, { searchName: { contains: " luc" } }] },
      ],
    });
    expect(lexicalNameWhere("é")).toBeNull();
  });
});

describe("orderByIds", () => {
  it("rétablit l'ordre de pertinence et écarte les lignes disparues", () => {
    const rows = [{ id: "b" }, { id: "a" }];
    expect(orderByIds(rows, ["a", "c", "b"])).toEqual([{ id: "a" }, { id: "b" }]);
  });
});

describe("searchPoliticianIdsByName", () => {
  it("ne lance aucune requête sous deux caractères utiles", async () => {
    queryRaw.mockReset();
    expect(await searchPoliticianIdsByName("é", { limit: 8 })).toEqual({
      ids: [],
      matchKind: "exact",
    });
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it("ne passe à la similarité que si la recherche exacte est vide", async () => {
    queryRaw.mockReset().mockResolvedValueOnce([{ id: "exact" }]);
    expect(await searchPoliticianIdsByName("odoul", { limit: 8 })).toEqual({
      ids: ["exact"],
      matchKind: "exact",
    });
    expect(queryRaw).toHaveBeenCalledTimes(1);

    queryRaw
      .mockReset()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "proche" }]);
    expect(await searchPoliticianIdsByName("melanchon", { limit: 8 })).toEqual({
      ids: ["proche"],
      matchKind: "approximate",
    });
    const approximate = queryRaw.mock.calls[1]![0] as { sql: string };
    expect(approximate.sql).toContain('<<% p."searchName"');
    expect(approximate.sql).toContain(`p."publicationStatus" = 'PUBLISHED'`);
  });
});

describe("périmètre des suggestions de personnes", () => {
  it("applique les candidats autorisés dans les deux passes, avant LIMIT", async () => {
    queryRaw
      .mockReset()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "eligible" }]);
    expect(
      await searchPoliticianIdsByName("melanchon", { limit: 3, candidateIds: ["eligible"] })
    ).toEqual({ ids: ["eligible"], matchKind: "approximate" });
    for (const [statement] of queryRaw.mock.calls) {
      expect(statement.sql.trim()).toMatch(/AND p.id IN \(\?\)[\s\S]*LIMIT \?$/);
      expect(statement.values).toContain("eligible");
      expect(statement.values.at(-1)).toBe(3);
    }
  });
  it("ne lance pas la passe approchante lorsqu'un nom correspond exactement", async () => {
    queryRaw.mockReset().mockResolvedValueOnce([{ id: "eligible" }]);
    await searchPoliticianIdsByName("melenchon", { limit: 3, candidateIds: ["eligible"] });
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });
  it("ne requête rien quand le périmètre est vide", async () => {
    queryRaw.mockReset();
    expect(await searchPoliticianIdsByName("melanchon", { limit: 3, candidateIds: [] })).toEqual({
      ids: [],
      matchKind: "exact",
    });
    expect(queryRaw).not.toHaveBeenCalled();
  });
});
