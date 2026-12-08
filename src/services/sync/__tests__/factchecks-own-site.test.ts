import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  factCheckFindUnique: vi.fn(),
  factCheckFindFirst: vi.fn(),
  factCheckCreate: vi.fn(),
  factCheckUpsert: vi.fn(),
  factCheckUpdate: vi.fn(),
  mentionUpdateMany: vi.fn(),
  mentionCreateMany: vi.fn(),
  transaction: vi.fn(),
  mentionFindMany: vi.fn(),
  mentionFindUnique: vi.fn(),
  mentionCreate: vi.fn(),
  searchClaims: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    factCheck: {
      findUnique: h.factCheckFindUnique,
      findFirst: h.factCheckFindFirst,
      create: h.factCheckCreate,
      upsert: h.factCheckUpsert,
      update: h.factCheckUpdate,
    },
    factCheckMention: {
      findMany: h.mentionFindMany,
      findUnique: h.mentionFindUnique,
      create: h.mentionCreate,
      updateMany: h.mentionUpdateMany,
      createMany: h.mentionCreateMany,
    },
    $transaction: h.transaction,
  },
}));
// The theme classifier calls Mistral: never from a test.
vi.mock("@/services/classify-theme", () => ({
  classifyFactCheckTheme: vi.fn().mockResolvedValue({ status: "theme", theme: "SANTE" }),
}));
vi.mock("@/lib/api", () => ({
  searchClaims: h.searchClaims,
  mapTextualRating: () => "MOSTLY_TRUE",
  fetchPageTitle: vi.fn(),
}));
vi.mock("@/lib/name-matching", () => ({
  normalizeText: (s: string) => s.toLowerCase(),
  buildPoliticianIndex: async () => [
    {
      id: "p1",
      fullName: "Camille Exemple",
      normalizedFullName: "camille exemple",
      normalizedLastName: "exemple",
    },
  ],
  findMentions: () => [],
}));
vi.mock("@/lib/identity/mention-blocklist", () => ({
  loadMentionBlocklist: async () => ({ isBlocked: () => false }),
}));
vi.mock("@/lib/sync", () => ({ syncMetadata: { get: vi.fn(), set: vi.fn() } }));
vi.mock("@/lib/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/utils")>()),
  sleep: async () => {},
}));
vi.mock("@/lib/politicians/profile-snapshot/request", () => ({
  requestProfileRefresh: vi.fn(),
}));

import { isOwnSiteUrl, syncFactchecks } from "../factchecks";

// Shape Google returns once it has indexed the ClaimReview JSON-LD of one of
// our own fact-check pages: our og:title, our name as publisher.
function review(url: string) {
  return {
    url,
    title: "Plutôt vrai : une vérification fictive",
    publisher: { name: "Poligraph" },
    textualRating: "Plutôt vrai",
    reviewDate: "2026-01-01",
    languageCode: "fr",
  };
}

function claimWith(...reviews: ReturnType<typeof review>[]) {
  return { text: "Une affirmation fictive", claimant: null, claimDate: null, claimReview: reviews };
}

describe("isOwnSiteUrl", () => {
  it("recognises our host and its subdomains", () => {
    expect(isOwnSiteUrl("https://poligraph.fr/factchecks/une-verif")).toBe(true);
    expect(isOwnSiteUrl("https://www.poligraph.fr/factchecks/une-verif")).toBe(true);
    expect(isOwnSiteUrl("https://POLIGRAPH.FR/factchecks/une-verif")).toBe(true);
  });

  it("compares the hostname, not a substring of the URL", () => {
    expect(isOwnSiteUrl("https://notpoligraph.fr/article")).toBe(false);
    expect(isOwnSiteUrl("https://poligraph.fr.example.org/article")).toBe(false);
    expect(isOwnSiteUrl("https://example.org/?ref=poligraph.fr")).toBe(false);
  });

  it("treats an unparseable URL as foreign instead of throwing", () => {
    expect(isOwnSiteUrl("pas une url")).toBe(false);
    expect(isOwnSiteUrl("")).toBe(false);
  });
});

describe("syncFactchecks et nos propres pages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.factCheckFindUnique.mockResolvedValue(null);
    h.factCheckFindFirst.mockResolvedValue(null);
    h.factCheckCreate.mockResolvedValue({ id: "f-nouveau" });
    h.factCheckUpsert.mockResolvedValue({ id: "f-reecrit" });
    h.mentionFindMany.mockResolvedValue([]);
    h.mentionFindUnique.mockResolvedValue(null);
  });

  it("n'importe pas une review qui pointe vers poligraph.fr", async () => {
    h.searchClaims.mockResolvedValue([
      claimWith(
        review("https://poligraph.fr/factchecks/une-verif"),
        review("https://www.poligraph.fr/factchecks/une-autre")
      ),
    ]);

    const stats = await syncFactchecks({ politician: "exemple" });

    expect(h.factCheckCreate).not.toHaveBeenCalled();
    // Nor merged as mentions into the original fact-check found by title.
    expect(h.factCheckFindFirst).not.toHaveBeenCalled();
    expect(h.mentionCreate).not.toHaveBeenCalled();
    expect(stats.ownSiteSkipped).toBe(2);
    expect(stats.factChecksCreated).toBe(0);
  });

  it("ne réécrit pas non plus nos pages avec --force", async () => {
    h.searchClaims.mockResolvedValue([
      claimWith(review("https://poligraph.fr/factchecks/une-verif")),
    ]);

    await syncFactchecks({ politician: "exemple", force: true });

    expect(h.factCheckUpsert).not.toHaveBeenCalled();
  });

  it("importe toujours la review du vrai média à côté", async () => {
    h.searchClaims.mockResolvedValue([
      claimWith(review("https://poligraph.fr/factchecks/une-verif"), {
        ...review("https://example.org/verif-fictive"),
        publisher: { name: "AFP Factuel" },
      }),
    ]);

    const stats = await syncFactchecks({ politician: "exemple" });

    expect(h.factCheckCreate).toHaveBeenCalledTimes(1);
    expect(h.factCheckCreate.mock.calls[0]![0].data.sourceUrl).toBe(
      "https://example.org/verif-fictive"
    );
    expect(stats.ownSiteSkipped).toBe(1);
    expect(stats.apiErrors).toBe(0);
  });
});

describe("syncFactchecks : raison de chaque review non créée", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.factCheckFindUnique.mockResolvedValue(null);
    h.factCheckFindFirst.mockResolvedValue(null);
    h.factCheckCreate.mockResolvedValue({ id: "f-nouveau" });
    h.mentionFindMany.mockResolvedValue([]);
    h.mentionFindUnique.mockResolvedValue({ id: "m-existant" });
  });

  it("compte à part les reviews déjà importées par URL et par titre", async () => {
    h.searchClaims.mockResolvedValue([
      claimWith(
        review("https://example.org/deja-par-url"),
        review("https://example.org/deja-par-titre"),
        { ...review("https://example.org/nouvelle"), publisher: { name: "AFP Factuel" } }
      ),
    ]);
    h.factCheckFindUnique.mockImplementation(async ({ where }: { where: { sourceUrl: string } }) =>
      where.sourceUrl === "https://example.org/deja-par-url"
        ? { id: "f-url", verdict: "Faux", publicationStatus: "PUBLISHED" }
        : null
    );
    h.factCheckFindFirst
      .mockResolvedValueOnce({ id: "f-titre", verdict: "Faux", publicationStatus: "PUBLISHED" })
      .mockResolvedValueOnce(null);

    const stats = await syncFactchecks({ politician: "exemple" });

    expect(stats.skippedKnownUrl).toBe(1);
    expect(stats.skippedKnownTitle).toBe(1);
    expect(stats.factChecksSkipped).toBe(2);
    expect(stats.factChecksCreated).toBe(1);
    expect(stats.draftsCreated).toBe(0);
  });

  it("compte les créations laissées en brouillon faute de rédaction autorisée", async () => {
    h.searchClaims.mockResolvedValue([
      claimWith({
        ...review("https://example.org/hors-liste"),
        publisher: { name: "Rédaction fictive hors liste" },
      }),
    ]);

    const stats = await syncFactchecks({ politician: "exemple" });

    expect(stats.factChecksCreated).toBe(1);
    expect(stats.draftsCreated).toBe(1);
  });

  it("avec --force, ne compte en brouillon que les lignes réellement insérées", async () => {
    h.searchClaims.mockResolvedValue([
      claimWith(
        {
          ...review("https://example.org/hors-liste-connue"),
          publisher: { name: "Rédaction fictive hors liste" },
        },
        {
          ...review("https://example.org/hors-liste-nouvelle"),
          publisher: { name: "Rédaction fictive hors liste" },
        }
      ),
    ]);
    h.factCheckFindUnique.mockImplementation(async ({ where }: { where: { sourceUrl: string } }) =>
      where.sourceUrl === "https://example.org/hors-liste-connue"
        ? { id: "f-connue", verdict: "Faux" }
        : null
    );

    const stats = await syncFactchecks({ politician: "exemple", force: true, dryRun: true });

    expect(stats.factChecksCreated).toBe(2);
    expect(stats.draftsCreated).toBe(1);
  });
});

describe("syncFactchecks : brouillon lu par flux RSS, en attente de verdict", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    h.factCheckFindFirst.mockResolvedValue(null);
    h.mentionFindMany.mockResolvedValue([]);
    // Interactive transaction: the callback receives the same mocked client.
    h.transaction.mockImplementation(async (run: (tx: unknown) => unknown) =>
      run({
        factCheck: { update: h.factCheckUpdate },
        factCheckMention: {
          findMany: h.mentionFindMany,
          createMany: h.mentionCreateMany,
          updateMany: h.mentionUpdateMany,
        },
      })
    );
  });

  const pending = { id: "f-flux", verdict: "", publicationStatus: "DRAFT" };

  it("le complète avec le verdict du balisage au lieu de l'ignorer comme déjà connu", async () => {
    h.searchClaims.mockResolvedValue([
      claimWith({
        ...review("https://example.org/lu-par-flux"),
        publisher: { name: "Franceinfo" },
      }),
    ]);
    h.factCheckFindUnique.mockResolvedValue(pending);

    const stats = await syncFactchecks({ politician: "exemple" });

    expect(stats.pendingCompleted).toBe(1);
    expect(stats.factChecksSkipped).toBe(0);
    expect(h.factCheckCreate).not.toHaveBeenCalled();
    expect(h.factCheckUpdate).toHaveBeenCalledWith({
      where: { id: "f-flux" },
      data: expect.objectContaining({
        claimText: "Une affirmation fictive",
        verdict: "Plutôt vrai",
        publicationStatus: "PUBLISHED",
      }),
    });
    expect(h.transaction).toHaveBeenCalledTimes(1);
  });

  it("lie les élus que le flux ne nommait pas, sans toucher aux mentions déjà posées", async () => {
    h.searchClaims.mockResolvedValue([claimWith(review("https://example.org/lu-par-flux"))]);
    h.factCheckFindUnique.mockResolvedValue(pending);
    // The feed linked another politician; the searched one (p1) is not linked yet.
    h.mentionFindMany.mockResolvedValue([{ politicianId: "p-du-flux" }]);

    const stats = await syncFactchecks({ politician: "exemple" });

    expect(h.mentionCreateMany).toHaveBeenCalledWith({
      data: [
        {
          factCheckId: "f-flux",
          politicianId: "p1",
          matchedName: "Camille Exemple",
          fullNameMatch: true,
          isClaimant: false,
        },
      ],
      skipDuplicates: true,
    });
    expect(stats.mentionsCreated).toBe(1);
  });

  it("ne recrée pas une mention que le brouillon porte déjà", async () => {
    h.searchClaims.mockResolvedValue([claimWith(review("https://example.org/lu-par-flux"))]);
    h.factCheckFindUnique.mockResolvedValue(pending);
    h.mentionFindMany.mockResolvedValue([{ politicianId: "p1" }]);

    await syncFactchecks({ politician: "exemple" });

    expect(h.mentionCreateMany).not.toHaveBeenCalled();
  });

  it("n'écrit rien en simulation", async () => {
    h.searchClaims.mockResolvedValue([claimWith(review("https://example.org/lu-par-flux"))]);
    h.factCheckFindUnique.mockResolvedValue(pending);

    const stats = await syncFactchecks({ politician: "exemple", dryRun: true });

    expect(stats.pendingCompleted).toBe(1);
    expect(h.factCheckUpdate).not.toHaveBeenCalled();
    expect(h.transaction).not.toHaveBeenCalled();
  });

  it("laisse en attente un brouillon que l'API renvoie sans verdict", async () => {
    h.searchClaims.mockResolvedValue([
      claimWith({ ...review("https://example.org/lu-par-flux"), textualRating: "" }),
    ]);
    h.factCheckFindUnique.mockResolvedValue(pending);

    const stats = await syncFactchecks({ politician: "exemple" });

    expect(stats.pendingCompleted).toBe(0);
    expect(stats.skippedKnownUrl).toBe(1);
    expect(h.factCheckUpdate).not.toHaveBeenCalled();
  });
});
