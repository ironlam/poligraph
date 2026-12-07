import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));

import { planDeclarations } from "@/services/sync/hatvp";
import type { HATVPCSV } from "@/services/sync/types";

const row = (overrides: Partial<HATVPCSV>) =>
  ({
    type_mandat: "depute",
    type_document: "dia",
    date_publication: "2024-10-01",
    date_depot: "2024-08-01",
    nom_fichier: "a.pdf",
    ...overrides,
  }) as HATVPCSV;

describe("déclarations à écrire pour un déclarant", () => {
  it("garde une déclaration par type et par année, la plus récente", () => {
    const planned = planDeclarations([
      row({ nom_fichier: "modif.pdf", type_document: "diam", date_publication: "2024-12-01" }),
      row({ nom_fichier: "premiere.pdf", type_document: "dia", date_publication: "2024-10-01" }),
      row({ nom_fichier: "2022.pdf", type_document: "dia", date_publication: "2022-10-01" }),
    ]);
    expect(planned.map((p) => `${p.type}:${p.year}:${p.row.nom_fichier}`).sort()).toEqual([
      "INTERETS:2022:2022.pdf",
      "INTERETS:2024:modif.pdf",
    ]);
  });
});
