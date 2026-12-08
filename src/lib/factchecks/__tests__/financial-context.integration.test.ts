// @vitest-environment node
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { assertLocalTestDb, describeIfLocalDb } from "@/test/db-guard";
import { financialDeclarationVersion, type FinancialContextInput } from "../financial-context";

// The opt-in Manual SQL guarantees container, never a development or production database.
const url = process.env.ALIAS_TEST_DATABASE_URL;
if (url) {
  const target = new URL(url);
  if (
    target.hostname !== "127.0.0.1" ||
    target.port !== "55485" ||
    target.pathname !== "/alias_test" ||
    target.username !== "alias_test" ||
    url !== process.env.DATABASE_URL
  ) {
    throw new Error("A dedicated local alias_test database is required");
  }
}
const describeDb = url ? describeIfLocalDb : describe.skip;
vi.mock("@/lib/db", async () => {
  const { PrismaClient } = await import("@/generated/prisma");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  return {
    db: new PrismaClient({
      adapter: new PrismaPg({ connectionString: process.env.ALIAS_TEST_DATABASE_URL }),
    }),
  };
});

describeDb("financial context migration and review transactions", () => {
  let db: typeof import("@/lib/db").db;
  let pool: Pool;
  let review: typeof import("../review-financial-context").reviewFinancialContext;
  let query: typeof import("@/lib/data/factcheck-financial-context").queryPublicFinancialContext;
  let body: Extract<FinancialContextInput, { action: "validate" }>;
  const fcId = "hatvp-context-test-fc";
  const meta = { ip: "127.0.0.1", userAgent: "integration-test" };
  beforeAll(async () => {
    assertLocalTestDb();
    pool = new Pool({ connectionString: url });
    await pool.query(
      `DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF; IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF; END $$`
    );
    // Test the committed SQL, including the constraints and private RLS absent from db push.
    await pool.query('DROP TABLE IF EXISTS "FactCheckFinancialContext"');
    await pool.query(
      readFileSync("prisma/migrations/manual/2026-12-03-factcheck-financial-context.sql", "utf8")
    );
    ({ db } = await import("@/lib/db"));
    ({ reviewFinancialContext: review } = await import("../review-financial-context"));
    ({ queryPublicFinancialContext: query } =
      await import("@/lib/data/factcheck-financial-context"));
    for (const [id, name] of [
      ["hatvp-subject", "Personne concernée"],
      ["hatvp-author", "Auteur distinct"],
    ] as const) {
      await db.politician.create({
        data: {
          id,
          slug: id,
          firstName: name,
          lastName: "Fixture",
          fullName: name,
          publicationStatus: "PUBLISHED",
        },
      });
    }
    await db.factCheck.create({
      data: {
        id: fcId,
        slug: fcId,
        claimText: "Revenus personnels discutés",
        claimant: "Auteur distinct",
        title: "Fact-check financier de test",
        verdict: "Non vérifiable",
        verdictRating: "UNVERIFIABLE",
        source: "AFP Factuel",
        sourceUrl: "https://example.test/hatvp-factcheck",
        publishedAt: new Date("2026-01-01"),
        publicationStatus: "PUBLISHED",
      },
    });
    await db.factCheckMention.createMany({
      data: [
        {
          factCheckId: fcId,
          politicianId: "hatvp-subject",
          matchedName: "Personne concernée",
          fullNameMatch: true,
          isClaimant: false,
        },
        {
          factCheckId: fcId,
          politicianId: "hatvp-author",
          matchedName: "Auteur distinct",
          fullNameMatch: true,
          isClaimant: true,
        },
      ],
    });
    const declaration = await db.declaration.create({
      data: {
        id: "hatvp-document",
        politicianId: "hatvp-subject",
        type: "INTERETS",
        year: 2025,
        hatvpUrl: "https://www.hatvp.fr/pages_nominatives/personne",
        pdfUrl: "https://www.hatvp.fr/livraison/dossiers/personne.pdf",
      },
    });
    body = {
      action: "validate",
      politicianId: "hatvp-subject",
      expectedReviewedAt: null,
      expectedClaimText: "Revenus personnels discutés",
      confirmed: true,
      documents: [{ id: declaration.id, version: financialDeclarationVersion(declaration) }],
      topic: "REVENUS",
      periodStartYear: 2020,
      periodEndYear: 2024,
      rationale: "La période et les revenus de la personne concernée ont été vérifiés.",
    };
  });
  afterAll(async () => {
    if (!db) return;
    await pool.query(
      'DROP TRIGGER IF EXISTS hatvp_test_audit_failure ON "AuditLog"; DROP FUNCTION IF EXISTS hatvp_test_audit_failure()'
    );
    await db.factCheckMention.deleteMany({ where: { factCheckId: fcId } });
    await db.factCheck.deleteMany({ where: { id: fcId } });
    await db.politician.deleteMany({ where: { id: { in: ["hatvp-subject", "hatvp-author"] } } });
    await db.auditLog.deleteMany({ where: { entityId: fcId } });
    await db.$disconnect();
    await pool.end();
  });
  it("keeps review notes private at the database boundary", async () => {
    const { rows } = await pool.query(
      `SELECT relrowsecurity,has_table_privilege('anon','"FactCheckFinancialContext"','SELECT') AS anon_read,has_table_privilege('authenticated','"FactCheckFinancialContext"','SELECT') AS auth_read FROM pg_class WHERE oid='"FactCheckFinancialContext"'::regclass`
    );
    expect(rows[0]).toEqual({ relrowsecurity: true, anon_read: false, auth_read: false });
  });
  it("publishes no reference without a review and rejects documents belonging to the other person", async () => {
    expect(await query(fcId)).toEqual([]);
    await expect(
      review(fcId, { ...body, politicianId: "hatvp-author" }, meta)
    ).rejects.toMatchObject({ status: 400 });
    expect(await db.factCheckFinancialContext.count({ where: { factCheckId: fcId } })).toBe(0);
  });
  it("publishes the selected subject independently of the claimant, then withdraws immediately", async () => {
    const result = await review(fcId, body, meta);
    const refs = await query(fcId);
    expect(refs).toHaveLength(1);
    expect(refs[0]?.subjectSlug).toBe("hatvp-subject");
    expect(refs[0]).not.toHaveProperty("rationale");
    await review(
      fcId,
      { action: "remove", politicianId: body.politicianId, expectedReviewedAt: result.reviewedAt },
      meta
    );
    expect(await query(fcId)).toEqual([]);
  });
  it("hides changed documents, changed claims, unconfirmed mentions and unpublished subjects", async () => {
    const result = await review(fcId, body, meta);
    await db.declaration.update({ where: { id: "hatvp-document" }, data: { pdfUrl: null } });
    expect(await query(fcId)).toEqual([]);
    await db.declaration.update({
      where: { id: "hatvp-document" },
      data: { pdfUrl: "https://www.hatvp.fr/livraison/dossiers/personne.pdf" },
    });
    await db.factCheck.update({ where: { id: fcId }, data: { claimText: "Autre affirmation" } });
    expect(await query(fcId)).toEqual([]);
    await db.factCheck.update({ where: { id: fcId }, data: { claimText: body.expectedClaimText } });
    await db.factCheckMention.update({
      where: { factCheckId_politicianId: { factCheckId: fcId, politicianId: "hatvp-subject" } },
      data: { matchedName: "Homonyme", fullNameMatch: false, reviewedAt: null },
    });
    expect(await query(fcId)).toEqual([]);
    await db.factCheckMention.update({
      where: { factCheckId_politicianId: { factCheckId: fcId, politicianId: "hatvp-subject" } },
      data: { matchedName: "Personne concernée", fullNameMatch: true },
    });
    await db.politician.update({
      where: { id: "hatvp-subject" },
      data: { publicationStatus: "DRAFT" },
    });
    expect(await query(fcId)).toEqual([]);
    await db.politician.update({
      where: { id: "hatvp-subject" },
      data: { publicationStatus: "PUBLISHED" },
    });
    await review(
      fcId,
      { action: "remove", politicianId: body.politicianId, expectedReviewedAt: result.reviewedAt },
      meta
    );
  });
  it("rolls back replacement when the audit insert fails", async () => {
    const result = await review(fcId, body, meta);
    const before = await db.factCheckFinancialContext.findMany({ where: { factCheckId: fcId } });
    const auditCount = await db.auditLog.count({ where: { entityId: fcId } });
    await pool.query(
      `CREATE FUNCTION hatvp_test_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."entityId"='hatvp-context-test-fc' THEN RAISE EXCEPTION 'forced audit failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER hatvp_test_audit_failure BEFORE INSERT ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION hatvp_test_audit_failure()`
    );
    try {
      await expect(
        review(fcId, { ...body, topic: "INDEMNITES", expectedReviewedAt: result.reviewedAt }, meta)
      ).rejects.toThrow();
      expect(await db.factCheckFinancialContext.findMany({ where: { factCheckId: fcId } })).toEqual(
        before
      );
      expect(await db.auditLog.count({ where: { entityId: fcId } })).toBe(auditCount);
    } finally {
      await pool.query(
        'DROP TRIGGER hatvp_test_audit_failure ON "AuditLog"; DROP FUNCTION hatvp_test_audit_failure()'
      );
    }
    await review(
      fcId,
      { action: "remove", politicianId: body.politicianId, expectedReviewedAt: result.reviewedAt },
      meta
    );
  });
});
