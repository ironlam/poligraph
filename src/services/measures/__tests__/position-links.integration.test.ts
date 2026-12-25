import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma";
import {
  draftInput,
  seedCandidacy,
  seedElection,
  seedPolitician,
} from "@/lib/measures/__tests__/helpers";
import { assertDisposableTestDb, describeIfDisposableDb } from "@/test/db-guard";

vi.mock("server-only", () => ({}));
const invalidateMeasurePages = vi.hoisted(() => vi.fn());
vi.mock("@/lib/measures/cache", () => ({
  invalidateMeasureTags: vi.fn(),
  invalidateMeasurePages,
}));

const SEARCH_MIGRATION = "prisma/migrations/20261129090000_politician_search_name/migration.sql";

/**
 * `prisma db push` knows the schema, not the SQL functions. Installs the committed normalization
 * function alone: the rest of that migration backfills politicians, which this suite never reads.
 */
async function installSearchNormalize(): Promise<void> {
  const sql = readFileSync(SEARCH_MIGRATION, "utf8");
  const start = sql.indexOf("CREATE OR REPLACE FUNCTION public.search_name_normalize(");
  const end = sql.indexOf("CREATE OR REPLACE FUNCTION public.politician_search_name(");
  if (start === -1 || end <= start) throw new Error("search_name_normalize introuvable");
  await db.$executeRaw(Prisma.raw(sql.slice(start, end)));
}

// Deferred: these modules import @/lib/db as a value, which throws at load without DATABASE_URL.
let db: typeof import("@/lib/db").db;
let service: typeof import("../position-links");
let transitions: typeof import("@/lib/measures/transitions");
let getMeasureOtherPositions: typeof import("@/lib/data/measure-other-positions").getMeasureOtherPositions;
let adminQuery: typeof import("@/app/admin/mesures/_data/position-links-query");

type Seeded = { measureId: string; revisionId: string };

async function publishFor(
  ids: { politicianId: string; electionId: string; candidacyId: string },
  text: string,
  validFrom: string
): Promise<Seeded> {
  const seeded = await transitions.createMeasure({
    ...ids,
    programEditionId: null,
    attribution: "PERSONAL",
    theme: "ENVIRONNEMENT_ENERGIE",
    precedingMeasureId: null,
    revision: {
      text,
      precision: null,
      validFrom: new Date(validFrom),
      extractionMethod: "MANUAL",
      extractionConfidence: null,
      extractorVersion: null,
    },
    sources: [
      {
        sourceKind: "DISCOURS_CAMPAGNE",
        tier: "PRIMARY",
        url: "https://example.org/meeting",
        page: null,
        publishedAt: new Date(validFrom),
      },
    ],
  });
  await transitions.reviewMeasureRevision({ ...seeded, reviewedBy: "relecteur" });
  await transitions.publishMeasureRevision(seeded);
  return seeded;
}

async function seedPair(): Promise<{ candidacyId: string; a: Seeded; b: Seeded }> {
  const politicianId = await seedPolitician();
  const electionId = await seedElection();
  const candidacyId = await seedCandidacy(politicianId, electionId);
  const ids = { politicianId, electionId, candidacyId };
  const a = await publishFor(ids, "Supprimer le fonds de rénovation.", "2026-10-01T00:00:00Z");
  const b = await publishFor(ids, "Doubler le fonds de rénovation.", "2026-12-01T00:00:00Z");
  return { candidacyId, a, b };
}

function pairInput(a: Seeded, b: Seeded) {
  return {
    measureId: a.measureId,
    revisionId: a.revisionId,
    otherMeasureId: b.measureId,
    otherRevisionId: b.revisionId,
    rationale: "L'une supprime le fonds, l'autre le double.",
    reviewedBy: "admin",
  };
}

describeIfDisposableDb("MeasurePositionLink : écriture et lecture publique", () => {
  beforeAll(async () => {
    assertDisposableTestDb();
    ({ db } = await import("@/lib/db"));
    service = await import("../position-links");
    transitions = await import("@/lib/measures/transitions");
    ({ getMeasureOtherPositions } = await import("@/lib/data/measure-other-positions"));
    adminQuery = await import("@/app/admin/mesures/_data/position-links-query");
    await installSearchNormalize();
  });

  beforeEach(() => {
    invalidateMeasurePages.mockClear();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("affiche le lien des deux côtés, avec le texte et la date de l'autre mesure", async () => {
    const { a, b } = await seedPair();
    const { id } = await service.createMeasurePositionLink(pairInput(a, b));

    const fromA = await getMeasureOtherPositions(a.measureId, a.revisionId);
    const fromB = await getMeasureOtherPositions(b.measureId, b.revisionId);
    expect(fromA.positions).toEqual([
      expect.objectContaining({
        text: "Doubler le fonds de rénovation.",
        validFrom: new Date("2026-12-01T00:00:00Z"),
      }),
    ]);
    expect(fromB.positions.map((p) => p.text)).toEqual(["Supprimer le fonds de rénovation."]);
    expect(invalidateMeasurePages.mock.calls[0]?.[0].toSorted()).toEqual(
      [a.measureId, b.measureId].toSorted()
    );
    const audit = await db.auditLog.count({
      where: { entityId: id, action: "CREATE_MEASURE_POSITION_LINK" },
    });
    expect(audit).toBe(1);
  });

  it("refuse un doublon, même saisi depuis l'autre mesure", async () => {
    const { a, b } = await seedPair();
    await service.createMeasurePositionLink(pairInput(a, b));
    await expect(service.createMeasurePositionLink(pairInput(b, a))).rejects.toThrow(
      /déjà reliées/
    );
  });

  it("refuse deux candidatures différentes, une mesure non publique et une justification vide", async () => {
    const { a, b } = await seedPair();
    const stranger = await seedPair();
    await expect(service.createMeasurePositionLink(pairInput(a, stranger.a))).rejects.toThrow(
      /même candidature/
    );
    await expect(
      service.createMeasurePositionLink({ ...pairInput(a, b), rationale: " " })
    ).rejects.toThrow(/justification/);
    await expect(service.createMeasurePositionLink(pairInput(a, a))).rejects.toThrow(/elle-même/);

    await transitions.depublishMeasure({ measureId: b.measureId, reason: "Source à vérifier" });
    await expect(service.createMeasurePositionLink(pairInput(a, b))).rejects.toThrow(/publiées/);
  });

  it("masque l'encart après une reformulation, puis le rétablit une fois confirmé", async () => {
    const { a, b } = await seedPair();
    const { id } = await service.createMeasurePositionLink(pairInput(a, b));

    const { revisionId } = await transitions.draftMeasureRevision(
      draftInput(b.measureId, "Tripler le fonds de rénovation.")
    );
    await transitions.reviewMeasureRevision({
      measureId: b.measureId,
      revisionId,
      reviewedBy: "relecteur",
    });
    await transitions.publishMeasureRevision({ measureId: b.measureId, revisionId });

    const hidden = await getMeasureOtherPositions(a.measureId, a.revisionId);
    expect(hidden).toEqual({ positions: [], linkedMeasureIds: [b.measureId] });
    expect((await getMeasureOtherPositions(b.measureId, revisionId)).positions).toEqual([]);
    expect(
      (await adminQuery.getPositionLinksForModeration(a.measureId, a.revisionId))[0]?.state
    ).toBe("REWORDED");

    // The reviewer still has the old wording on screen: refused.
    await expect(
      service.confirmMeasurePositionLink({ ...pairInput(a, b), linkId: id })
    ).rejects.toThrow(/a changé/);

    await service.confirmMeasurePositionLink({
      ...pairInput(a, { measureId: b.measureId, revisionId }),
      linkId: id,
    });
    expect(
      (await getMeasureOtherPositions(a.measureId, a.revisionId)).positions.map((p) => p.text)
    ).toEqual(["Tripler le fonds de rénovation."]);
  });

  it("n'affiche pas une mesure dépubliée, et retire le lien une seule fois", async () => {
    const { a, b } = await seedPair();
    const { id } = await service.createMeasurePositionLink(pairInput(a, b));
    await transitions.depublishMeasure({ measureId: b.measureId, reason: "Source à vérifier" });

    expect((await getMeasureOtherPositions(a.measureId, a.revisionId)).positions).toEqual([]);
    expect(
      (await adminQuery.getPositionLinksForModeration(a.measureId, a.revisionId))[0]?.state
    ).toBe("HIDDEN");

    await service.deleteMeasurePositionLink({ linkId: id, deletedBy: "admin" });
    await expect(
      service.deleteMeasurePositionLink({ linkId: id, deletedBy: "admin" })
    ).rejects.toThrow(/n'existe plus/);
  });

  it("cherche dans les mesures publiées de la candidature, sans elle-même ni les mesures déjà reliées", async () => {
    const { candidacyId, a, b } = await seedPair();
    await seedPair();
    const found = await adminQuery.searchLinkableMeasures({
      measureId: a.measureId,
      candidacyId,
      search: "renovation fonds",
    });
    expect(found.total).toBe(1);
    expect(found.results.map((r) => r.id)).toEqual([b.measureId]);

    await service.createMeasurePositionLink(pairInput(a, b));
    const afterLink = await adminQuery.searchLinkableMeasures({
      measureId: a.measureId,
      candidacyId,
      search: "renovation fonds",
    });
    expect(afterLink.total).toBe(0);
  });
});
