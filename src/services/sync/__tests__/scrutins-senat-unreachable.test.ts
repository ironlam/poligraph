import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchError, findUnique } = vi.hoisted(() => ({
  fetchError: { current: new Error("fetch failed: timeout") as Error },
  findUnique: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    externalId: { findMany: vi.fn().mockResolvedValue([]) },
    legislativeDossier: { findMany: vi.fn().mockResolvedValue([]) },
    syncMetadata: { findUnique },
  },
}));

vi.mock("@/lib/api/http-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/http-client")>()),
  HTTPClient: class {
    getText() {
      return Promise.reject(fetchError.current);
    }
    get() {
      return Promise.reject(fetchError.current);
    }
  },
}));

import {
  SENATE_MAX_UNREACHABLE_MS,
  shouldDeferSenateOutage,
  syncScrutinsSenat,
} from "@/services/sync/scrutins-senat";

/** What Node's fetch throws when every address of the host times out. */
function connectionTimeout(): Error {
  const attempts = new AggregateError(
    [
      Object.assign(new Error("connect ETIMEDOUT 45.85.54.126:443"), { code: "ETIMEDOUT" }),
      Object.assign(new Error("connect ENETUNREACH 2a0e:b880:17:8000::aa:443"), {
        code: "ENETUNREACH",
      }),
    ],
    ""
  );
  Object.assign(attempts, { code: "ETIMEDOUT" });
  return new Error(
    "fetch failed <- [ETIMEDOUT] (https://www.senat.fr/scrutin-public/scr2026.html)",
    {
      cause: new TypeError("fetch failed", { cause: attempts }),
    }
  );
}

function lastReached(msAgo: number) {
  return {
    sourceKey: "votes-senat:reachable",
    lastSyncAt: new Date(Date.now() - msAgo),
    etag: null,
    lastModified: null,
    cursor: null,
    contentHash: null,
    itemCount: null,
    lastDurationS: null,
    extra: null,
  };
}

describe("sync des scrutins du Sénat quand senat.fr est injoignable", () => {
  beforeEach(() => {
    findUnique.mockReset();
    fetchError.current = new Error("fetch failed: timeout");
  });

  it("remonte une erreur au lieu de finir en succès avec 0 scrutin", async () => {
    const stats = await syncScrutinsSenat(2026, true, false, false);

    expect(stats.scrutinsProcessed).toBe(0);
    expect(stats.errors).toHaveLength(1);
    expect(stats.errors[0]).toContain("Session 2026");
    expect(stats.errors[0]).toContain("timeout");
    expect(stats.deferred).toBeUndefined();
  });

  it("reporte le passage quand la connexion échoue et que la dernière lecture est récente", async () => {
    fetchError.current = connectionTimeout();
    findUnique.mockResolvedValue(lastReached(8 * 60 * 60 * 1000));

    const stats = await syncScrutinsSenat(2026, true, false, false);

    expect(stats.errors).toEqual([]);
    expect(stats.deferred).toContain("senat.fr injoignable");
  });

  it("échoue quand senat.fr reste injoignable depuis plus d'un jour", async () => {
    fetchError.current = connectionTimeout();
    findUnique.mockResolvedValue(lastReached(SENATE_MAX_UNREACHABLE_MS + 60_000));

    const stats = await syncScrutinsSenat(2026, true, false, false);

    expect(stats.deferred).toBeUndefined();
    expect(stats.errors).toHaveLength(1);
    expect(stats.errors[0]).toContain("Session 2026");
  });

  it("échoue sur une réponse HTTP en erreur, même avec une lecture récente", async () => {
    findUnique.mockResolvedValue(lastReached(60_000));

    const stats = await syncScrutinsSenat(2026, true, false, false);

    expect(stats.deferred).toBeUndefined();
    expect(stats.errors).toHaveLength(1);
  });
});

describe("shouldDeferSenateOutage", () => {
  const now = new Date("2026-12-25T12:00:00Z");

  it("reporte tant que la dernière lecture date de moins d'un jour", () => {
    expect(shouldDeferSenateOutage(new Date("2026-12-25T00:00:00Z"), now)).toBe(true);
  });

  it("échoue au-delà d'un jour, ou sans lecture enregistrée", () => {
    expect(shouldDeferSenateOutage(new Date("2026-12-24T11:00:00Z"), now)).toBe(false);
    expect(shouldDeferSenateOutage(null, now)).toBe(false);
  });
});
