import { describe, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma";

const { queryRaw } = vi.hoisted(() => ({ queryRaw: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { $queryRaw: queryRaw } }));

import {
  lexicalMatch,
  listingIdsMatching,
  parseSearchQuery,
  searchWithFallback,
  SEARCH_FIELDS,
} from "../engine";

describe("parseSearchQuery", () => {
  it("normalise comme la colonne indexée et garde tous les mots d'un nom", () => {
    expect(parseSearchQuery("Le Pen", "name")).toEqual({
      normalized: "le pen",
      tokens: ["le", "pen"],
    });
  });

  it("retire les mots outils et les lettres isolées d'un titre, garde un chiffre isolé", () => {
    expect(parseSearchQuery("Réforme de la retraite à 64 ans", "text")?.tokens).toEqual([
      "reforme",
      "retraite",
      "64",
      "ans",
    ]);
    expect(parseSearchQuery("49.3", "text")?.tokens).toEqual(["49", "3"]);
  });

  it("garde les mots outils quand la saisie ne contient rien d'autre", () => {
    expect(parseSearchQuery("de la", "text")?.tokens).toEqual(["de", "la"]);
  });

  it("renvoie null sous deux caractères utiles", () => {
    expect(parseSearchQuery("é", "name")).toBeNull();
    expect(parseSearchQuery("%_%", "text")).toBeNull();
  });
});

describe("lexicalMatch", () => {
  it("passe les motifs en paramètres et cible l'expression indexée", () => {
    const { where } = lexicalMatch(SEARCH_FIELDS.scrutinTitle, {
      normalized: "retraites",
      tokens: ["retraites"],
    });
    expect(where.sql).toBe('(public.search_name_normalize(s."title") LIKE ?)');
    expect(where.values).toEqual(["%retraites%"]);
  });
});

describe("searchWithFallback", () => {
  const query = { normalized: "marseile", tokens: ["marseile"] };

  it("ne lance la passe approchante que si la passe lexicale est vide", async () => {
    const run = vi.fn().mockResolvedValueOnce(["exact"]);
    expect(await searchWithFallback(SEARCH_FIELDS.communeName, query, run)).toEqual({
      rows: ["exact"],
      matchKind: "exact",
    });
    expect(run).toHaveBeenCalledTimes(1);

    run.mockReset().mockResolvedValueOnce([]).mockResolvedValueOnce(["proche"]);
    expect(await searchWithFallback(SEARCH_FIELDS.communeName, query, run)).toEqual({
      rows: ["proche"],
      matchKind: "approximate",
    });
    const approximate = run.mock.calls[1]![0] as { where: Prisma.Sql };
    expect(approximate.where.sql).toContain('<<% public.search_name_normalize(c."name")');
  });
});

describe("listingIdsMatching", () => {
  it("ne lance aucune requête pour une saisie vide et borne le nombre d'ids", async () => {
    queryRaw.mockReset();
    const select = (where: Prisma.Sql) =>
      Prisma.sql`SELECT fc.id FROM "FactCheck" fc WHERE ${where}`;
    expect(await listingIdsMatching(SEARCH_FIELDS.factCheckTitle, " ", "text", select)).toBeNull();
    expect(queryRaw).not.toHaveBeenCalled();

    queryRaw.mockResolvedValueOnce([{ id: "fc-1" }]);
    expect(
      await listingIdsMatching(SEARCH_FIELDS.factCheckTitle, "inflation", "text", select)
    ).toEqual(["fc-1"]);
    const sql = queryRaw.mock.calls[0]![0] as Prisma.Sql;
    expect(sql.sql).toMatch(/LIMIT \?$/);
    expect(sql.values.at(-1)).toBe(5000);
  });
});
