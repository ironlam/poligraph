import { beforeEach, describe, expect, it, vi } from "vitest";

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { affair: { findMany } } }));
import { getFinancialProceedings } from "../court-directory";

describe("Dossiers nominatifs du registre financier", () => {
  beforeEach(() => findMany.mockReset());

  it("limite le rapprochement aux pièces exactes, aux personnes directement visées et aux affaires publiques financières", async () => {
    const url = "https://www.ccomptes.fr/fr/publications/commune-de-test";
    findMany.mockResolvedValue([]);
    await getFinancialProceedings([url]);
    const { where } = findMany.mock.calls[0]![0];
    expect(where).toMatchObject({
      publicationStatus: "PUBLISHED",
      involvement: { in: ["DIRECT"] },
      jurisdictionOrder: "FINANCIER",
      subjectLabel: null,
      politician: { publicationStatus: "PUBLISHED" },
      sources: {
        some: { AND: [expect.objectContaining({ OR: expect.any(Array) }), { url: { in: [url] } }] },
      },
    });
    expect(where.status).toBeUndefined(); // Includes favorable outcomes.
  });

  it("affiche uniquement le parti historique public", async () => {
    const historic = { name: "Parti du dossier", slug: "parti-du-dossier", shortName: "PD" };
    findMany.mockResolvedValue([
      { partyAtTime: null },
      { partyAtTime: { ...historic, _count: { politicians: 0, candidacies: 0 } } },
      { partyAtTime: { ...historic, _count: { politicians: 0, candidacies: 1 } } },
    ]);
    const result = await getFinancialProceedings();
    expect(result.map((r) => r.party)).toEqual([null, null, historic]);
    expect(findMany.mock.calls[0]![0].select.politician.select.currentParty).toBeUndefined();
  });
});
