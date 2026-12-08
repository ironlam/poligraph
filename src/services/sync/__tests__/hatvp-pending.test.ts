import { describe, expect, it } from "vitest";
import {
  diffPendingDeclarations,
  parseDepositDay,
  planPendingDeclarations,
} from "@/services/sync/hatvp-pending";
import type { HATVPCSV } from "@/services/sync/types";

const row = (overrides: Partial<HATVPCSV>) =>
  ({
    classement: "philippeaaaedouard7438",
    type_mandat: "commune",
    type_document: "di",
    date_depot: "2026-05-18",
    url_dossier: "/pages_nominatives/philippe-edouard",
    statut_publication: "Déclaration déposée - publication à venir",
    ...overrides,
  }) as HATVPCSV;

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe("dépôts HATVP en attente de publication", () => {
  it("lit une date de dépôt ISO et refuse le reste", () => {
    expect(parseDepositDay("2026-11-23")).toEqual(day("2026-11-23"));
    expect(parseDepositDay("")).toBeNull();
    expect(parseDepositDay("23/11/2026")).toBeNull();
  });

  it("garde un dépôt par type et par jour, quel que soit le nombre de mandats", () => {
    const planned = planPendingDeclarations("p1", [
      row({ type_mandat: "commune", date_depot: "2026-05-18" }),
      row({ type_mandat: "epci", date_depot: "2026-05-18" }),
      row({ type_document: "dim", date_depot: "2026-11-23" }),
      row({ type_document: "dspm", date_depot: "2026-11-23" }),
    ]);
    expect(planned.map((p) => `${p.type}:${p.depositedAt.toISOString().slice(0, 10)}`)).toEqual([
      "INTERETS:2026-05-18",
      "INTERETS:2026-11-23",
      "PATRIMOINE_MODIFICATION:2026-11-23",
    ]);
    expect(planned[0]!.hatvpUrl).toBe("https://www.hatvp.fr/pages_nominatives/philippe-edouard");
  });

  it("écarte une ligne sans date de dépôt ou d'un document qui n'est pas une déclaration", () => {
    expect(
      planPendingDeclarations("p1", [
        row({ date_depot: "" }),
        row({ type_document: "appreciation" }),
      ])
    ).toEqual([]);
  });

  it("crée, retire et relie ce qui a changé, sans toucher au reste", () => {
    const stored = [
      {
        id: "a",
        politicianId: "p1",
        type: "INTERETS" as const,
        depositedAt: day("2026-05-18"),
        hatvpUrl: "u1",
      },
      {
        id: "b",
        politicianId: "p1",
        type: "INTERETS" as const,
        depositedAt: day("2026-05-22"),
        hatvpUrl: "u1",
      },
      {
        id: "c",
        politicianId: "p2",
        type: "INTERETS" as const,
        depositedAt: day("2026-05-22"),
        hatvpUrl: "old",
      },
    ];
    const wanted = [
      {
        politicianId: "p1",
        type: "INTERETS" as const,
        depositedAt: day("2026-05-18"),
        hatvpUrl: "u1",
      },
      {
        politicianId: "p2",
        type: "INTERETS" as const,
        depositedAt: day("2026-05-22"),
        hatvpUrl: "new",
      },
      {
        politicianId: "p3",
        type: "INTERETS" as const,
        depositedAt: day("2026-05-22"),
        hatvpUrl: "u3",
      },
    ];
    const diff = diffPendingDeclarations(stored, wanted);
    expect(diff.remove).toEqual(["b"]);
    expect(diff.relink).toEqual([{ id: "c", hatvpUrl: "new" }]);
    expect(diff.create.map((entry) => entry.politicianId)).toEqual(["p3"]);
  });
});
