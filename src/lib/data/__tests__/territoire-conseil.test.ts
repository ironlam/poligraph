import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ findMany: vi.fn() }));

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { territoireEvenement: { findMany: h.findMany } } }));

import { CONSEIL_DOCUMENTS, CONSEIL_DOCUMENTS_LECTURE } from "@/config/conseil-municipal";
import { getSeancesConseil } from "@/lib/data/territoire-conseil";

/** `count` rows, four documents per session, newest session first. */
function rows(count: number, dateOf = (i: number) => Math.floor(i / 4)) {
  return Array.from({ length: count }, (_, i) => {
    const day = new Date(Date.UTC(2026, 11, 31) - dateOf(i) * 86_400_000);
    return {
      id: `ev-${i}`,
      occurredOn: day,
      payload: { document: CONSEIL_DOCUMENTS[i % 4] },
      sourceUrl: `https://www.ville.example/doc-${i}.pdf`,
    };
  });
}

beforeEach(() => vi.clearAllMocks());

describe("getSeancesConseil", () => {
  it("lit une ligne de plus que la borne pour savoir si la dernière séance est coupée", async () => {
    h.findMany.mockResolvedValue(rows(8));
    const result = await getSeancesConseil("78498");
    expect(h.findMany.mock.calls[0]![0].take).toBe(CONSEIL_DOCUMENTS_LECTURE + 1);
    expect(result).toMatchObject({ total: 8, tronque: false });
  });

  it("garde une séance complète qui tombe pile sur la borne", async () => {
    // The look-ahead row starts a new session: nothing read is cut.
    h.findMany.mockResolvedValue(rows(CONSEIL_DOCUMENTS_LECTURE + 1));
    const result = await getSeancesConseil("78498");
    expect(result.total).toBe(CONSEIL_DOCUMENTS_LECTURE);
    expect(result.tronque).toBe(true);
  });

  it("écarte la séance coupée par la borne", async () => {
    // Sessions of four shifted by two: the last session read continues past the bound.
    h.findMany.mockResolvedValue(
      rows(CONSEIL_DOCUMENTS_LECTURE + 1, (i) => Math.floor((i + 2) / 4))
    );
    const result = await getSeancesConseil("78498");
    expect(result.total).toBe(CONSEIL_DOCUMENTS_LECTURE - 2);
  });

  it("ne vide jamais la page quand toutes les lignes lues sont d'une même séance", async () => {
    h.findMany.mockResolvedValue(rows(CONSEIL_DOCUMENTS_LECTURE + 1, () => 0));
    const result = await getSeancesConseil("78498");
    expect(result.total).toBe(CONSEIL_DOCUMENTS_LECTURE);
    expect(result.seances).toHaveLength(1);
  });
});
