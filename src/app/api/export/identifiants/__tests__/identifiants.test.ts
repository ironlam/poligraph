import { describe, it, expect, vi, beforeEach } from "vitest";

const findMany = vi.fn().mockResolvedValue([]);
vi.mock("@/lib/db", () => ({
  db: { politician: { findMany: (...a: unknown[]) => findMany(...a) } },
}));

import { NextRequest } from "next/server";
import { GET } from "@/app/api/export/identifiants/route";
import {
  IDENTIFIER_EXPORT_COLUMNS,
  IDENTIFIER_SOURCE_LIST,
  hasIdentifier,
  toIdentifierRow,
} from "@/app/api/export/identifiants/columns";

const call = () =>
  GET(new NextRequest("https://poligraph.fr/api/export/identifiants"), {
    params: Promise.resolve({}),
  });

const PERSON = {
  publicId: "PG-000001",
  slug: "jeanne-exemple",
  firstName: "Jeanne",
  lastName: "Exemple",
};

describe("colonnes de l'export des identifiants", () => {
  it("keeps the published header set and its order", () => {
    expect(IDENTIFIER_EXPORT_COLUMNS.map((c) => c.header)).toEqual([
      "poligraph_id",
      "nom",
      "prenom",
      "url_poligraph",
      "id_assemblee_nationale",
      "id_senat",
      "id_parlement_europeen",
      "id_hatvp",
      "id_wikidata",
    ]);
  });

  it("carries the five open sources and no other", () => {
    expect([...IDENTIFIER_SOURCE_LIST].sort()).toEqual([
      "ASSEMBLEE_NATIONALE",
      "HATVP",
      "PARLEMENT_EUROPEEN",
      "SENAT",
      "WIKIDATA",
    ]);
  });

  it("puts each identifier in the column of its source", () => {
    const row = toIdentifierRow(
      {
        ...PERSON,
        externalIds: [
          { source: "ASSEMBLEE_NATIONALE", externalId: "PA1234" },
          { source: "WIKIDATA", externalId: "Q42" },
        ],
      },
      "https://poligraph.fr"
    );
    expect(row).toEqual({
      poligraphId: "PG-000001",
      lastName: "Exemple",
      firstName: "Jeanne",
      profileUrl: "https://poligraph.fr/politiques/jeanne-exemple",
      assembleeNationale: "PA1234",
      senat: "",
      parlementEuropeen: "",
      hatvp: "",
      wikidata: "Q42",
    });
  });

  it("joins several identifiers of one source in a stable order", () => {
    const row = toIdentifierRow(
      {
        ...PERSON,
        externalIds: [
          { source: "SENAT", externalId: "19999b" },
          { source: "SENAT", externalId: "04001a" },
          { source: "SENAT", externalId: "19999b" },
        ],
      },
      "https://poligraph.fr"
    );
    expect(row.senat).toBe("04001a;19999b");
  });

  it("drops an identifier whose source is not on the list", () => {
    const row = toIdentifierRow(
      { ...PERSON, externalIds: [{ source: "OPENSANCTIONS", externalId: "Q1-os" }] },
      "https://poligraph.fr"
    );
    expect(hasIdentifier(row)).toBe(false);
    expect(Object.values(row).join(" ")).not.toContain("Q1-os");
  });
});

describe("/api/export/identifiants", () => {
  beforeEach(() => {
    findMany.mockReset();
    findMany.mockResolvedValue([]);
  });

  it("reads published profiles only, and only the listed sources", async () => {
    await call();
    const args = findMany.mock.calls[0]![0] as {
      where: Record<string, unknown>;
      select: { externalIds: { where: unknown } };
    };
    expect(args.where).toMatchObject({ publicationStatus: "PUBLISHED" });
    expect(args.select.externalIds.where).toEqual({ source: { in: IDENTIFIER_SOURCE_LIST } });
  });

  it("never asks for more than one page of politicians in a single query", async () => {
    findMany.mockImplementation(async ({ take }: { take: number }) =>
      Array.from({ length: take }, () => ({ ...PERSON, externalIds: [] }))
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await call();
    expect(findMany.mock.calls.length).toBeGreaterThan(1);
    for (const [args] of findMany.mock.calls) {
      expect((args as { take: number }).take).toBeLessThanOrEqual(5000);
    }
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("plafond"));
    warn.mockRestore();
  });

  it("serves a cacheable CSV purged with the politicians", async () => {
    findMany.mockResolvedValue([
      { ...PERSON, externalIds: [{ source: "HATVP", externalId: "exemple-jeanne" }] },
    ]);
    const response = await call();
    expect(response.status).toBe(200);
    const tags = response.headers.get("Vercel-Cache-Tag")?.split(",") ?? [];
    expect(tags).toContain("export:politicians");
    expect(tags).toContain("exports");
    const body = await response.text();
    expect(body).toContain("poligraph_id,nom,prenom,url_poligraph");
    expect(body).toContain("PG-000001,Exemple,Jeanne");
    expect(body).toContain("exemple-jeanne");
  });
});
