import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const dangerouslyDeleteByTag = vi.fn().mockResolvedValue(undefined);
const captureException = vi.fn();
const consoleLog = vi.spyOn(console, "log").mockImplementation(() => {});
let afterThrows = false;
const scheduled: Array<() => Promise<void>> = [];

vi.mock("@vercel/functions", () => ({
  dangerouslyDeleteByTag: (...args: unknown[]) => dangerouslyDeleteByTag(...args),
}));

const revalidateTag = vi.fn();
vi.mock("next/cache", () => ({
  revalidateTag: (...args: unknown[]) => revalidateTag(...args),
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

vi.mock("next/server", () => ({
  after: (callback: () => Promise<void>) => {
    // Next throws when `after()` is called outside a request context.
    if (afterThrows) throw new Error("`after()` was called outside a request scope");
    scheduled.push(callback);
  },
}));

vi.mock("@sentry/nextjs", () => ({
  captureException: (...args: unknown[]) => captureException(...args),
}));

import {
  communePageCdnTags,
  invalidateEntity,
  purgeCommunePages,
  revalidateAll,
  revalidateTags,
  updateTags,
} from "@/lib/cache";
import { SCRUTIN_PAGE_CDN_TAG } from "@/lib/cache/cdn-cache-headers";
import { SCRUTIN_PAGE_DATA_TAG } from "@/lib/cache-tags";

/** Run what `after()` collected, the way the platform would after the response. */
async function flushAfter() {
  const callbacks = scheduled.splice(0);
  for (const callback of callbacks) await callback();
}

/** The CSV export tags purged so far. The scrutin pages' CDN tag is tested on its own below. */
function exportPurges(): string[] {
  return dangerouslyDeleteByTag.mock.calls
    .map((call) => call[0] as string)
    .filter((tag) => tag.startsWith("export"));
}

function purged(): string[] {
  return dangerouslyDeleteByTag.mock.calls.map((call) => call[0] as string);
}

describe("purge des exports depuis invalidateEntity, revalidateAll et revalidateTags", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL", "1");
    dangerouslyDeleteByTag.mockClear();
    captureException.mockClear();
    consoleLog.mockClear();
    scheduled.length = 0;
    afterThrows = false;
  });
  afterEach(() => vi.unstubAllEnvs());

  it("hard-deletes the affairs export when an affair is written", async () => {
    invalidateEntity("affair", "une-affaire");
    await flushAfter();
    // No options: the default `revalidationDeadlineSeconds` is 0, immediate delete.
    // Passing 10 here would serve the stale (possibly depublished) content for 10s.
    expect(dangerouslyDeleteByTag).toHaveBeenCalledWith("export:affairs");
  });

  it("emits a positive trace when a purge succeeds, since a silent no-op purge and a real one both resolve without error", async () => {
    invalidateEntity("affair", "une-affaire");
    await flushAfter();
    expect(consoleLog).toHaveBeenCalledWith(
      expect.stringContaining("purge du tag export:affairs demandée")
    );
  });

  it.each([
    ["politician", "export:politicians"],
    ["factcheck", "export:factchecks"],
    ["vote", "export:votes"],
  ] as const)("hard-deletes %s exports", async (type, tag) => {
    invalidateEntity(type);
    await flushAfter();
    expect(dangerouslyDeleteByTag).toHaveBeenCalledWith(tag);
  });

  it("purges no export for an entity that has no CSV export", async () => {
    invalidateEntity("dossier");
    invalidateEntity("stats");
    await flushAfter();
    expect(exportPurges()).toEqual([]);
  });

  it("purges the three party-bearing exports when a party is written", async () => {
    // The affaires and factchecks exports serialize the politician's currentParty, and the
    // affaires one also serializes partyAtTime. Purging export:parties alone would leave a
    // renamed party visible in two public CSV files for the whole tier.
    invalidateEntity("party", "un-parti");
    await flushAfter();
    const purged = exportPurges().sort();
    expect(purged).toEqual(["export:affairs", "export:factchecks", "export:politicians"]);
  });

  it("purges the affaires and factchecks exports when a politician changes party", async () => {
    invalidateEntity("politician", "un-politique");
    await flushAfter();
    const purged = exportPurges().sort();
    expect(purged).toEqual([
      "export:affairs",
      "export:factchecks",
      "export:politicians",
      "export:territories",
    ]);
  });

  it("purges the politiques export when an affair is written, for its affairs count", async () => {
    invalidateEntity("affair", "une-affaire");
    await flushAfter();
    const purged = exportPurges().sort();
    expect(purged).toEqual(["export:affairs", "export:politicians"]);
  });

  it("leaves the votes export alone, it carries no politician and no party", async () => {
    invalidateEntity("vote");
    await flushAfter();
    expect(exportPurges()).toEqual(["export:votes"]);
  });

  it("does not throw when `after()` has no request scope (script, sync job)", () => {
    afterThrows = true;
    expect(() => invalidateEntity("affair", "une-affaire")).not.toThrow();
  });

  it("keeps the mutation alive but reports loudly when the purge fails", async () => {
    dangerouslyDeleteByTag.mockRejectedValueOnce(new Error("edge indisponible"));
    invalidateEntity("affair", "une-affaire");
    await expect(flushAfter()).resolves.toBeUndefined();
    expect(captureException).toHaveBeenCalled();
  });

  it("purges nothing outside Vercel, so local work does not hit the edge", async () => {
    vi.stubEnv("VERCEL", "");
    invalidateEntity("affair", "une-affaire");
    await flushAfter();
    expect(dangerouslyDeleteByTag).not.toHaveBeenCalled();
  });

  it("hard-deletes every export at once after a full sync", async () => {
    revalidateAll();
    await flushAfter();
    expect(dangerouslyDeleteByTag).toHaveBeenCalledWith("exports");
  });

  it("purges the rollup tag once, not once per tag in ALL_TAGS", async () => {
    revalidateAll();
    await flushAfter();
    expect(exportPurges()).toEqual(["exports"]);
  });

  it("hard-deletes the votes export on the tag the daily sync actually posts", async () => {
    revalidateTags(["votes"]);
    await flushAfter();
    expect(dangerouslyDeleteByTag).toHaveBeenCalledWith("export:votes");
  });

  it("purges every export the second sync batch touches, and only those", async () => {
    revalidateTags(["dossiers", "stats", "politicians", "factchecks"]);
    await flushAfter();
    const purged = exportPurges().sort();
    expect(purged).toEqual([
      "export:affairs",
      "export:factchecks",
      "export:politicians",
      "export:territories",
    ]);
  });

  it("purges an export once when several posted tags share it", async () => {
    // "politicians" and "factchecks" both depend on export:politicians and export:factchecks.
    revalidateTags(["politicians", "factchecks"]);
    await flushAfter();
    const purged = exportPurges().sort();
    expect(purged).toEqual([
      "export:affairs",
      "export:factchecks",
      "export:politicians",
      "export:territories",
    ]);
  });

  it("purges no export for a tag with no export behind it", async () => {
    revalidateTags(["elections", "dossiers", "stats"]);
    await flushAfter();
    expect(exportPurges()).toEqual([]);
  });

  it("hard-deletes the territoires export when the territoires tag is refreshed", async () => {
    revalidateTags(["territoires"]);
    await flushAfter();
    expect(exportPurges()).toEqual(["export:territories"]);
  });

  it("hard-deletes the territoires export when a mandate is written, a mayor may change", async () => {
    invalidateEntity("mandate");
    await flushAfter();
    expect(exportPurges()).toEqual(["export:territories"]);
  });

  it("hard-deletes the governments export when the gouvernements tag is refreshed", async () => {
    revalidateTags(["gouvernements"]);
    await flushAfter();
    expect(exportPurges()).toEqual(["export:governments"]);
  });

  // The two lookup tables are keyed on different vocabularies (entity type vs cache tag
  // name) and are therefore kept separate. Nothing but this test stops them from drifting:
  // a dependency added to one and forgotten in the other would purge on an admin write but
  // not after a sync, or the reverse, and neither path would fail.
  it.each([
    ["affair", "affairs"],
    ["politician", "politicians"],
    ["party", "parties"],
    ["factcheck", "factchecks"],
    ["vote", "votes"],
  ] as const)("describes %s the same way as the %s tag", async (entity, cacheTag) => {
    invalidateEntity(entity);
    await flushAfter();
    const fromEntity = exportPurges().sort();

    dangerouslyDeleteByTag.mockClear();
    revalidateTags([cacheTag]);
    await flushAfter();
    const fromCacheTag = exportPurges().sort();

    expect(fromEntity).toEqual(fromCacheTag);
    expect(fromEntity.length).toBeGreaterThan(0);
  });
});

describe("purge des pages de scrutin gardées par le CDN", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL", "1");
    dangerouslyDeleteByTag.mockClear();
    revalidateTag.mockClear();
    scheduled.length = 0;
    afterThrows = false;
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ["votes"],
    ["politicians"],
    ["parties"],
    ["dossiers"],
    ["groupes"],
    ["scrutin-analysis"],
    ["scrutin-analysis:cm123"],
    ["historical-group-positions"],
    ["feature-flags"],
  ])("supprime leur copie quand %s est purgé", async (tag) => {
    revalidateTags([tag]);
    await flushAfter();
    expect(purged()).toContain(SCRUTIN_PAGE_CDN_TAG);
  });

  it("les supprime une seule fois pour plusieurs tags lus", async () => {
    revalidateTags(["votes", "politicians", "scrutin-analysis:cm123"]);
    await flushAfter();
    expect(purged().filter((tag) => tag === SCRUTIN_PAGE_CDN_TAG)).toHaveLength(1);
  });

  it.each([["affairs"], ["elections"], ["stats"], ["territoires"], ["changelog"]])(
    "ne les touche pas pour %s, qu'elles ne lisent pas",
    async (tag) => {
      revalidateTags([tag]);
      await flushAfter();
      expect(purged()).not.toContain(SCRUTIN_PAGE_CDN_TAG);
    }
  );

  it("ne les touche pas pour un mandat qui ne change pas les listes", async () => {
    invalidateEntity("mandate", undefined, { affectsListings: false });
    await flushAfter();
    expect(purged()).not.toContain(SCRUTIN_PAGE_CDN_TAG);
  });

  it.each([["politician"], ["party"], ["mandate"], ["vote"], ["dossier"]] as const)(
    "les supprime après l'écriture d'un %s",
    async (type) => {
      invalidateEntity(type);
      await flushAfter();
      expect(purged()).toContain(SCRUTIN_PAGE_CDN_TAG);
    }
  );

  it.each([["affair"], ["factcheck"], ["stats"]] as const)(
    "ne les touche pas après l'écriture d'un %s",
    async (type) => {
      invalidateEntity(type);
      await flushAfter();
      expect(purged()).not.toContain(SCRUTIN_PAGE_CDN_TAG);
    }
  );

  it("les supprime après une synchro complète et un titre éditorialisé", async () => {
    revalidateAll();
    updateTags(["votes"]);
    await flushAfter();
    expect(purged().filter((tag) => tag === SCRUTIN_PAGE_CDN_TAG)).toHaveLength(2);
  });

  // A "max" purge serves stale entries to a dynamic render: the first render after the deletion
  // would put them back in the CDN for a day. Their readers must be expired before the deletion.
  it("expire d'abord les lecteurs de la page, puis supprime la copie CDN", async () => {
    revalidateTags(["votes"]);
    expect(revalidateTag).toHaveBeenCalledWith("votes", "max");
    expect(revalidateTag).toHaveBeenCalledWith(SCRUTIN_PAGE_DATA_TAG, { expire: 0 });
    expect(purged()).not.toContain(SCRUTIN_PAGE_CDN_TAG);
    await flushAfter();
    expect(purged()).toContain(SCRUTIN_PAGE_CDN_TAG);
  });

  it("n'expire pas les lecteurs de la page pour un tag qu'elle ne lit pas", () => {
    revalidateTags(["affairs"]);
    expect(revalidateTag).not.toHaveBeenCalledWith(SCRUTIN_PAGE_DATA_TAG, expect.anything());
  });
});

describe("purge des pages d'une commune corrigée", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL", "1");
    dangerouslyDeleteByTag.mockClear();
    revalidateTag.mockClear();
    scheduled.length = 0;
    afterThrows = false;
  });
  afterEach(() => vi.unstubAllEnvs());

  it("nomme les pages par leur adresse lisible et par le code INSEE", () => {
    expect(communePageCdnTags("69063", "Collonges-au-Mont-d'Or")).toEqual([
      "commune-page-collonges-au-mont-d-or-69063",
      "municipales-commune-69063",
    ]);
  });

  it("expire les lectures de la commune avant de supprimer ses pages du CDN", async () => {
    purgeCommunePages("31557", "Tournefeuille");
    expect(revalidateTag).toHaveBeenCalledWith("territoire:31557", { expire: 0 });
    await flushAfter();
    expect(purged()).toEqual(["commune-page-tournefeuille-31557", "municipales-commune-31557"]);
  });

  it("ne purge aucune autre page", async () => {
    purgeCommunePages("31557", "Tournefeuille");
    await flushAfter();
    expect(purged()).not.toContain(SCRUTIN_PAGE_CDN_TAG);
    expect(purged().some((tag) => tag.startsWith("export"))).toBe(false);
  });
});
