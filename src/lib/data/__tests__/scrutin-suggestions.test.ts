import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@/generated/prisma";
import { searchScrutinSuggestions } from "../scrutins";
import { accentInsensitivePattern } from "@/lib/votes/scrutin-search";

const mocks = vi.hoisted(() => ({ queryRaw: vi.fn(), findMany: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: { $queryRaw: mocks.queryRaw, scrutin: { findMany: mocks.findMany } },
}));

/** The candidate query sent to PostgreSQL, whitespace collapsed. */
function sentQuery() {
  const sql = mocks.queryRaw.mock.calls[0]![0] as Prisma.Sql;
  return { text: sql.sql.replace(/\s+/g, " "), values: sql.values };
}

const row = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  slug: `scrutin-${id}`,
  title: `Titre officiel ${id}`,
  votingDate: new Date("2026-03-02T10:00:00Z"),
  result: "ADOPTED",
  chamber: "AN",
  sourceUrl: null,
  policyTitle: null,
  ...extra,
});

describe("searchScrutinSuggestions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.queryRaw.mockResolvedValue([{ id: "b" }, { id: "a" }]);
    mocks.findMany.mockResolvedValue([row("a"), row("b", { slug: null, chamber: "SENAT" })]);
  });

  it.each(["", "a", "!!!", "de la"])("ne lit aucune donnée pour %j", async (q) => {
    expect(await searchScrutinSuggestions(q, {})).toEqual({ scrutins: [] });
    expect(mocks.queryRaw).not.toHaveBeenCalled();
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("cherche dans le titre indexé, hors amendements par défaut, cinq résultats au plus", async () => {
    await searchScrutinSuggestions("retraites", {});
    const { text, values } = sentQuery();
    expect(text).toContain('public.search_name_normalize(s."title")');
    expect(text).toContain('s."type"::text <>');
    expect(values).toContain("AMENDEMENT");
    expect(text).not.toContain("ScrutinPolicyTitle");
    expect(text).toMatch(/LIMIT \? \) c ORDER BY c\."rank" DESC/);
    expect(values).toContain(200);
    expect(text).toMatch(/LIMIT 5\s*$/);
  });

  it("exige aussi le test de mots du listing sur le titre, pour rester parmi ses résultats", async () => {
    await searchScrutinSuggestions("49.3 œuvre", {});
    const { text, values } = sentQuery();
    expect(text.match(/s\."title" ~\* \?/g)).toHaveLength(2);
    expect(values).toEqual(
      expect.arrayContaining([accentInsensitivePattern("49.3"), accentInsensitivePattern("œuvre")])
    );
  });

  it("applique les filtres du listing et écarte les valeurs hors liste", async () => {
    await searchScrutinSuggestions("budget", {
      chamber: "SENAT",
      result: "REJECTED",
      theme: "ECONOMIE_BUDGET",
      legislature: 17,
      type: "amendements",
    });
    const { text, values } = sentQuery();
    for (const column of ["chamber", "result", "theme", "type"]) {
      expect(text).toContain(`s."${column}"::text =`);
    }
    expect(text).toContain('s."legislature" =');
    expect(values).toEqual(
      expect.arrayContaining(["SENAT", "REJECTED", "ECONOMIE_BUDGET", 17, "AMENDEMENT"])
    );

    mocks.queryRaw.mockClear();
    await searchScrutinSuggestions("budget", { chamber: "DROP", result: "x", theme: "y" });
    const unknown = sentQuery().text;
    expect(unknown).not.toContain('s."chamber"');
    expect(unknown).not.toContain('s."result"');
    expect(unknown).not.toContain('s."theme"');
  });

  it("garde les amendements parmi les votes expliqués, comme le listing", async () => {
    await searchScrutinSuggestions("budget", { explainedOnly: true });
    const { text } = sentQuery();
    expect(text).toContain('"ScrutinPolicyTitle" pt');
    expect(text).toContain("pt.\"status\" = 'APPROVED'");
    expect(text).not.toContain('s."type"::text <>');
  });

  it("garde l'ordre classé et affiche le titre public, avec chambre et date", async () => {
    mocks.findMany.mockResolvedValue([
      row("a", {
        policyTitle: {
          status: "APPROVED",
          policyTitle: "Report de l'âge légal de départ à la retraite",
          policySubtitle: null,
          officialSourceUrl: null,
          proceduralLabel: null,
        },
      }),
      row("b", { slug: null, chamber: "SENAT" }),
    ]);
    const { scrutins } = await searchScrutinSuggestions("retraite", {});
    expect(scrutins.map((s) => s.slug)).toEqual(["b", "scrutin-a"]);
    expect(scrutins[0]).toEqual({
      slug: "b",
      title: "Titre officiel b",
      chamber: "SENAT",
      votingDate: "2026-03-02T10:00:00.000Z",
    });
    expect(scrutins[1]!.title).toBe("Report de l'âge légal de départ à la retraite");
  });

  it("n'hydrate rien quand aucun titre ne correspond", async () => {
    mocks.queryRaw.mockResolvedValue([]);
    expect(await searchScrutinSuggestions("zzzz", {})).toEqual({ scrutins: [] });
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
});
