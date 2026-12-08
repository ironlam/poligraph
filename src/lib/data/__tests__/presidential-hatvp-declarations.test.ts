import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCandidates: vi.fn(),
  findPoliticians: vi.fn(),
  findElection: vi.fn(),
  cacheTag: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    election: { findUnique: mocks.findElection },
    politician: { findMany: mocks.findPoliticians },
  },
}));
vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: mocks.cacheTag }));
vi.mock("../presidential-candidates-public", () => ({
  getPublicPresidentialCandidates: mocks.getCandidates,
}));

import {
  getPresidentialHatvpDeclarations,
  loadPresidentialHatvpDeclarations,
} from "../presidential-hatvp-declarations";

function candidate(id: string, name: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    candidateName: name,
    politicianSlug: name.toLowerCase().replace(" ", "-"),
    status: "DECLARE",
    partyLabel: null,
    accentColor: null,
    ...overrides,
  };
}

function declaration(id: string, type: string, year: number, updatedAt: string) {
  return {
    id,
    type,
    year,
    hatvpUrl: "https://www.hatvp.fr/pages_nominatives/x",
    pdfUrl: null,
    updatedAt: new Date(updatedAt),
  };
}

describe("patrimoine et intérêts des candidats", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findElection.mockResolvedValue({ id: "e1" });
    mocks.getCandidates.mockResolvedValue([
      candidate("c1", "Alice Martin"),
      candidate("c2", "Bruno Zola", { status: "RETIRE" }),
      candidate("c3", "Chloé Petit", { politicianSlug: null }),
      candidate("c4", "David Roux"),
    ]);
    mocks.findPoliticians.mockResolvedValue([
      {
        slug: "alice-martin",
        declarations: [
          declaration("d1", "INTERETS", 2024, "2026-04-05T00:00:00Z"),
          declaration("d2", "PATRIMOINE_DEBUT_MANDAT", 2024, "2026-10-21T00:00:00Z"),
        ],
        hatvpPendingDeclarations: [],
        mandates: [{ type: "DEPUTE" }],
      },
      {
        slug: "david-roux",
        declarations: [],
        hatvpPendingDeclarations: [
          {
            type: "INTERETS",
            depositedAt: new Date("2026-11-23T00:00:00Z"),
            hatvpUrl: "https://www.hatvp.fr/pages_nominatives/roux-david",
            updatedAt: new Date("2026-12-08T00:00:00Z"),
          },
        ],
        mandates: [],
      },
    ]);
  });

  it("garde une ligne par candidature en cours, dans l'ordre reçu, même sans déclaration", async () => {
    const data = await loadPresidentialHatvpDeclarations("presidentielle-2027");
    expect(data.candidates.map((row) => row.name)).toEqual([
      "Alice Martin",
      "Chloé Petit",
      "David Roux",
    ]);
    expect(data.candidates[1]).toMatchObject({ slug: null, interests: [], assets: [] });
    expect(data.candidates[2]).toMatchObject({ interests: [], assets: [], obligations: [] });
    // A filing awaiting publication is shown, with the person's page, and never counted.
    expect(data.candidates[2]!.pending).toEqual([
      {
        type: "INTERETS",
        label: "Intérêts et activités",
        depositedAt: new Date("2026-11-23T00:00:00Z"),
      },
    ]);
    expect(data.candidates[2]!.hatvpUrl).toBe("https://www.hatvp.fr/pages_nominatives/roux-david");
    expect(data.totals).toEqual({ candidacies: 3, withDeclaration: 1, declarations: 2 });
  });

  it("ne lit que les personnes des candidatures en cours", async () => {
    await loadPresidentialHatvpDeclarations("presidentielle-2027");
    expect(mocks.findPoliticians.mock.calls[0]![0].where).toEqual({
      slug: { in: ["alice-martin", "david-roux"] },
    });
  });

  it("date la page de la dernière déclaration ou du dernier dépôt modifié, et de rien d'autre", async () => {
    const data = await loadPresidentialHatvpDeclarations("presidentielle-2027");
    expect(data.lastUpdatedAt?.toISOString()).toBe("2026-12-08T00:00:00.000Z");

    mocks.findPoliticians.mockResolvedValue([]);
    const empty = await loadPresidentialHatvpDeclarations("presidentielle-2027");
    expect(empty.lastUpdatedAt).toBeNull();
  });

  it("donne les mêmes champs à chaque candidature", async () => {
    const data = await loadPresidentialHatvpDeclarations("presidentielle-2027");
    const shapes = data.candidates.map((row) => Object.keys(row).sort().join(","));
    expect(new Set(shapes).size).toBe(1);
  });

  it("suit la synchronisation HATVP et les candidatures de l'élection", async () => {
    await getPresidentialHatvpDeclarations("presidentielle-2027");
    expect(mocks.cacheTag).toHaveBeenCalledWith(
      "declarations",
      "politicians",
      "election-candidacies:e1"
    );
  });

  it("rend null pour une élection inconnue", async () => {
    mocks.findElection.mockResolvedValue(null);
    expect(await getPresidentialHatvpDeclarations("inconnue")).toBeNull();
  });
});
