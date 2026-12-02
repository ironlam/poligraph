import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ findMany: vi.fn(), count: vi.fn(), cacheTag: vi.fn() }));

vi.mock("next/cache", () => ({ cacheTag: h.cacheTag, cacheLife: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: { territoireEvenement: { findMany: h.findMany, count: h.count } },
}));

import { getRendezVousCandidat } from "@/lib/data/candidate-rendez-vous";

const JOUR = 86_400_000;
let n = 0;
const row = (decalage: number, over: Record<string, unknown> = {}) => ({
  id: `ev-${++n}`,
  type: "RENDEZ_VOUS_CANDIDAT",
  occurredOn: new Date(Math.floor(Date.now() / JOUR) * JOUR + decalage * JOUR),
  payload: { nom: "Jean Exemple", forme: "MEETING", lieu: "Le Havre", confirme: false },
  territoryCode: "76351",
  sourceUrl: "https://www.exemple-campagne.fr/agenda",
  ...over,
});
/** First call reads what is to come, second what is past. */
const base = (aVenir: unknown[], passes: unknown[], total = aVenir.length) => {
  h.findMany.mockResolvedValueOnce(aVenir).mockResolvedValueOnce(passes);
  h.count.mockResolvedValueOnce(total);
};

beforeEach(() => vi.clearAllMocks());

describe("getRendezVousCandidat", () => {
  it("ne rend rien sans rendez-vous publié, et lit par la candidature", async () => {
    base([], []);
    expect(await getRendezVousCandidat("cand-1")).toBeNull();
    expect(h.cacheTag).toHaveBeenCalledWith("rendez-vous:cand-1");
    for (const [args] of h.findMany.mock.calls) {
      expect(args.where).toMatchObject({ candidacyId: "cand-1", status: "PUBLISHED" });
      expect(args.take).toBeLessThanOrEqual(5);
    }
  });

  it("montre les prochains, les passés repliés, la commune et son département", async () => {
    const presseUrl = "https://www.lemonde.fr/politique/article/x.html";
    const tenu = { nom: "Jean Exemple", forme: "MEETING", lieu: "Brest", confirme: true };
    base(
      [row(2), row(9)],
      [row(-3, { territoryCode: "29019", payload: { ...tenu, presseUrl } })],
      7
    );
    const bloc = (await getRendezVousCandidat("cand-1"))!;
    expect(bloc).toMatchObject({ aVenir: true, totalAVenir: 7 });
    expect(bloc.cartes).toHaveLength(2);
    expect(bloc.cartes[0]?.commune).toEqual({
      nom: "Le Havre (Seine-Maritime)",
      href: "/territoires/communes/le-havre-76351",
    });
    expect(bloc.passes[0]).toMatchObject({ confirme: true, commune: { nom: "Brest (Finistère)" } });
    expect(bloc.sources).toEqual([
      { label: "exemple-campagne.fr", url: "https://www.exemple-campagne.fr/agenda" },
      { label: "lemonde.fr", url: presseUrl },
    ]);
  });

  it("sans rien à venir, garde les trois derniers pendant 60 jours puis disparaît", async () => {
    base([], [row(-1), row(-5), row(-20), row(-30)]);
    const bloc = (await getRendezVousCandidat("cand-1"))!;
    expect(bloc).toMatchObject({ aVenir: false, passes: [], totalAVenir: 0 });
    expect(bloc.cartes).toHaveLength(3);

    base([], [row(-61)]);
    expect(await getRendezVousCandidat("cand-1")).toBeNull();
  });

  it("écarte une ligne dont le contenu ne se lit plus", async () => {
    base([row(2, { payload: { nom: "x" } })], []);
    expect(await getRendezVousCandidat("cand-1")).toBeNull();
  });
});
