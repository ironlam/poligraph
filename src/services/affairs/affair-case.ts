import { db, type DbTransactionClient } from "@/lib/db";
import { Prisma } from "@/generated/prisma";
import { generateSlug } from "@/lib/utils";

/**
 * Dossier commun (#1479, lot 2) : the only writer of `AffairCase` and `Affair.caseId`.
 *
 * A case groups the affairs of several people born of one procedure. It carries no
 * status, no publication and no involvement (RGPD art. 10): each person's situation
 * stays on their own fiche. Attaching an affair to a case publishes nothing and changes
 * nothing on the fiche itself, and every gesture is written to the audit log in the
 * same transaction.
 */

export type AffairCaseErrorCode =
  | "CASE_NOT_FOUND"
  | "AFFAIR_NOT_FOUND"
  | "AFFAIR_IN_OTHER_CASE"
  | "AFFAIR_NOT_IN_CASE"
  | "SEVERAL_CASES"
  | "TITLE_REQUIRED"
  | "CONCURRENT_CHANGE"
  | "CASE_CONFLICT_ON_MERGE";

export class AffairCaseError extends Error {
  constructor(
    public readonly code: AffairCaseErrorCode,
    message: string
  ) {
    super(message);
    this.name = "AffairCaseError";
  }
}

export interface AuditMeta {
  ip: string | null;
  userAgent: string | null;
}

type Tx = DbTransactionClient;

const ENTITY = "AffairCase";

async function audit(
  tx: Tx,
  caseId: string,
  action: "CREATE" | "UPDATE",
  changes: Prisma.InputJsonObject,
  meta: AuditMeta
) {
  await tx.auditLog.create({
    data: {
      action,
      entityType: ENTITY,
      entityId: caseId,
      changes,
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    },
  });
}

/**
 * Writes `caseId` without touching `Affair.updatedAt`, and only if it still holds `expected`.
 *
 * Joining a case is not an edit of the fiche. Bumping `updatedAt` would mark every
 * DISTINCT or UNCERTAIN ruling on the affair as stale and send its pairs back to the
 * duplicate queue (seen on 2026-12-01 when the first cases were created).
 *
 * The condition makes the check and the write one statement: two requests that both
 * read `caseId: null` cannot both succeed, the second one would otherwise move the
 * fiche out of the first case without anyone asking for it.
 */
async function setCaseId(tx: Tx, affairId: string, caseId: string | null, expected: string | null) {
  const updated = await tx.$executeRaw`
    UPDATE "Affair" SET "caseId" = ${caseId}
    WHERE "id" = ${affairId} AND "caseId" IS NOT DISTINCT FROM ${expected}::text`;
  if (updated !== 1) {
    throw new AffairCaseError(
      "CONCURRENT_CHANGE",
      "Le dossier de cette fiche vient de changer. Rechargez la page et recommencez."
    );
  }
}

async function uniqueSlug(tx: Tx, title: string): Promise<string> {
  const base = generateSlug(title) || "dossier";
  const taken = await tx.affairCase.findMany({
    where: { slug: { startsWith: base } },
    select: { slug: true },
  });
  const used = new Set(taken.map((t) => t.slug));
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

async function attach(tx: Tx, caseId: string, affairIds: string[], meta: AuditMeta) {
  const affairs = await tx.affair.findMany({
    where: { id: { in: affairIds } },
    select: { id: true, caseId: true },
  });
  if (affairs.length !== new Set(affairIds).size) {
    throw new AffairCaseError("AFFAIR_NOT_FOUND", "Affaire introuvable");
  }
  const elsewhere = affairs.find((a) => a.caseId && a.caseId !== caseId);
  if (elsewhere) {
    throw new AffairCaseError(
      "AFFAIR_IN_OTHER_CASE",
      "Une des affaires appartient déjà à un autre dossier. Retirez-la de ce dossier d’abord."
    );
  }
  const added: string[] = [];
  for (const affair of affairs) {
    if (affair.caseId === caseId) continue;
    await setCaseId(tx, affair.id, caseId, null);
    await audit(tx, caseId, "UPDATE", { addedAffairId: affair.id }, meta);
    added.push(affair.id);
  }
  return added;
}

export async function createAffairCase(
  input: { title: string; summary?: string | null; affairIds?: string[] },
  meta: AuditMeta
) {
  const title = input.title.trim();
  if (!title) throw new AffairCaseError("TITLE_REQUIRED", "Titre requis");
  return db.$transaction(async (tx) => {
    const slug = await uniqueSlug(tx, title);
    const created = await tx.affairCase.create({
      data: { title, slug, summary: input.summary?.trim() || null },
    });
    await audit(tx, created.id, "CREATE", { title, slug, summary: created.summary }, meta);
    const added = input.affairIds?.length
      ? await attach(tx, created.id, input.affairIds, meta)
      : [];
    return { id: created.id, slug: created.slug, added };
  });
}

/** Renaming keeps the slug: it will carry the public URL (lot 3). */
export async function updateAffairCase(
  caseId: string,
  input: { title?: string; summary?: string | null },
  meta: AuditMeta
) {
  return db.$transaction(async (tx) => {
    const before = await tx.affairCase.findUnique({
      where: { id: caseId },
      select: { title: true, summary: true },
    });
    if (!before) throw new AffairCaseError("CASE_NOT_FOUND", "Dossier introuvable");

    const data: { title?: string; summary?: string | null } = {};
    if (input.title !== undefined) {
      const title = input.title.trim();
      if (!title) throw new AffairCaseError("TITLE_REQUIRED", "Titre requis");
      if (title !== before.title) data.title = title;
    }
    if (input.summary !== undefined) {
      const summary = input.summary?.trim() || null;
      if (summary !== before.summary) data.summary = summary;
    }
    if (Object.keys(data).length === 0) return { changed: false };

    await tx.affairCase.update({ where: { id: caseId }, data });
    await audit(
      tx,
      caseId,
      "UPDATE",
      {
        ...(data.title !== undefined ? { title: { from: before.title, to: data.title } } : {}),
        ...(data.summary !== undefined
          ? { summary: { from: before.summary, to: data.summary } }
          : {}),
      },
      meta
    );
    return { changed: true };
  });
}

export async function addAffairToCase(caseId: string, affairId: string, meta: AuditMeta) {
  return db.$transaction(async (tx) => {
    const found = await tx.affairCase.findUnique({ where: { id: caseId }, select: { id: true } });
    if (!found) throw new AffairCaseError("CASE_NOT_FOUND", "Dossier introuvable");
    const added = await attach(tx, caseId, [affairId], meta);
    return { added: added.length > 0 };
  });
}

/** Removing the last affair leaves an empty case: it stays, invisible, until reused. */
export async function removeAffairFromCase(caseId: string, affairId: string, meta: AuditMeta) {
  return db.$transaction(async (tx) => {
    const affair = await tx.affair.findUnique({
      where: { id: affairId },
      select: { caseId: true },
    });
    if (!affair) throw new AffairCaseError("AFFAIR_NOT_FOUND", "Affaire introuvable");
    if (affair.caseId !== caseId) {
      throw new AffairCaseError("AFFAIR_NOT_IN_CASE", "Cette affaire n’est pas dans ce dossier");
    }
    await setCaseId(tx, affairId, null, caseId);
    await audit(tx, caseId, "UPDATE", { removedAffairId: affairId }, meta);
    return { removed: true };
  });
}

/**
 * Puts several affairs in the same case: the duplicate queue (a pair ruled LINKED) and
 * the press workbench (affairs one article is linked to).
 *
 * The target is the case given, else the single case some of them already share, else
 * a new case with the title given. Two different existing cases are refused: merging
 * cases is an editorial decision this endpoint does not take.
 */
export async function groupAffairsInCase(
  input: { affairIds: string[]; caseId?: string; title?: string },
  meta: AuditMeta
) {
  const affairIds = [...new Set(input.affairIds)];
  const affairs = await db.affair.findMany({
    where: { id: { in: affairIds } },
    select: { id: true, caseId: true },
  });
  if (affairs.length !== affairIds.length) {
    throw new AffairCaseError("AFFAIR_NOT_FOUND", "Affaire introuvable");
  }

  if (input.caseId) {
    const caseId = input.caseId;
    return db.$transaction(async (tx) => {
      const found = await tx.affairCase.findUnique({ where: { id: caseId }, select: { id: true } });
      if (!found) throw new AffairCaseError("CASE_NOT_FOUND", "Dossier introuvable");
      const added = await attach(tx, caseId, affairIds, meta);
      return { caseId, created: false, added };
    });
  }

  const existing = [...new Set(affairs.map((a) => a.caseId).filter((c): c is string => !!c))];
  if (existing.length > 1) {
    throw new AffairCaseError(
      "SEVERAL_CASES",
      "Ces affaires appartiennent déjà à des dossiers différents. Regroupez-les depuis l’écran d’un dossier."
    );
  }
  if (existing.length === 1) {
    const caseId = existing[0]!;
    return db.$transaction(async (tx) => {
      const added = await attach(tx, caseId, affairIds, meta);
      return { caseId, created: false, added };
    });
  }

  if (!input.title?.trim()) {
    throw new AffairCaseError(
      "TITLE_REQUIRED",
      "Aucune de ces affaires n’a de dossier : donnez un titre pour en créer un."
    );
  }
  const created = await createAffairCase({ title: input.title, affairIds }, meta);
  return { caseId: created.id, created: true, added: created.added };
}

/**
 * Called by the affair merge, inside its transaction, before the absorbed row is deleted.
 *
 * The survivor inherits the absorbed fiche's case when it has none, so the membership is
 * not lost with the deleted row. Two different cases are refused: which one is right is
 * an editorial decision the merge cannot take.
 */
export async function transferCaseOnMerge(
  tx: Tx,
  keepId: string,
  removeId: string,
  meta: AuditMeta
) {
  const rows = await tx.affair.findMany({
    where: { id: { in: [keepId, removeId] } },
    select: { id: true, caseId: true },
  });
  const keep = rows.find((r) => r.id === keepId)?.caseId ?? null;
  const remove = rows.find((r) => r.id === removeId)?.caseId ?? null;
  if (!remove) return;
  if (keep && keep !== remove) {
    throw new AffairCaseError(
      "CASE_CONFLICT_ON_MERGE",
      "Fusion refusée : les deux fiches appartiennent à des dossiers communs différents. Retirez l’une d’elles de son dossier d’abord."
    );
  }
  if (!keep) {
    await setCaseId(tx, keepId, remove, null);
    await audit(tx, remove, "UPDATE", { addedAffairId: keepId, mergedFrom: removeId }, meta);
  }
  await audit(tx, remove, "UPDATE", { removedAffairId: removeId, mergedInto: keepId }, meta);
}

// ─── Lectures admin ────────────────────────────────────────────────────────────

export async function listAffairCases() {
  const cases = await db.affairCase.findMany({
    select: {
      id: true,
      slug: true,
      title: true,
      updatedAt: true,
      affairs: {
        select: { publicationStatus: true, politician: { select: { fullName: true } } },
      },
    },
    orderBy: { updatedAt: "desc" },
    take: 500,
  });
  return cases.map((c) => ({
    id: c.id,
    slug: c.slug,
    title: c.title,
    updatedAt: c.updatedAt.toISOString(),
    affairCount: c.affairs.length,
    publishedCount: c.affairs.filter((a) => a.publicationStatus === "PUBLISHED").length,
    people: [...new Set(c.affairs.map((a) => a.politician.fullName))],
  }));
}

export async function getAffairCaseDetail(caseId: string) {
  const found = await db.affairCase.findUnique({
    where: { id: caseId },
    select: {
      id: true,
      slug: true,
      title: true,
      summary: true,
      createdAt: true,
      updatedAt: true,
      affairs: {
        select: {
          id: true,
          publicId: true,
          slug: true,
          title: true,
          status: true,
          involvement: true,
          publicationStatus: true,
          politician: { select: { id: true, fullName: true, slug: true } },
          pressArticles: {
            select: {
              role: true,
              article: {
                select: { id: true, title: true, url: true, feedSource: true, publishedAt: true },
              },
            },
          },
          courtDecisions: {
            select: {
              courtDecision: {
                select: {
                  id: true,
                  court: true,
                  chamber: true,
                  decisionDate: true,
                  pourvoiNumber: true,
                  solution: true,
                  sourceUrl: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!found) return null;

  // One row per article or decision, with the fiches citing it: an article naming
  // three people is linked three times, and reads once here.
  const articles = new Map<
    string,
    {
      id: string;
      title: string;
      url: string;
      feedSource: string;
      publishedAt: string;
      affairIds: string[];
    }
  >();
  const decisions = new Map<
    string,
    {
      id: string;
      court: string | null;
      chamber: string | null;
      decisionDate: string | null;
      pourvoiNumber: string | null;
      solution: string | null;
      sourceUrl: string | null;
      affairIds: string[];
    }
  >();
  for (const affair of found.affairs) {
    for (const link of affair.pressArticles) {
      const a = link.article;
      const row = articles.get(a.id) ?? {
        id: a.id,
        title: a.title,
        url: a.url,
        feedSource: a.feedSource,
        publishedAt: a.publishedAt.toISOString(),
        affairIds: [],
      };
      row.affairIds.push(affair.id);
      articles.set(a.id, row);
    }
    for (const link of affair.courtDecisions) {
      const d = link.courtDecision;
      const row = decisions.get(d.id) ?? {
        id: d.id,
        court: d.court,
        chamber: d.chamber,
        decisionDate: d.decisionDate?.toISOString() ?? null,
        pourvoiNumber: d.pourvoiNumber,
        solution: d.solution,
        sourceUrl: d.sourceUrl,
        affairIds: [],
      };
      row.affairIds.push(affair.id);
      decisions.set(d.id, row);
    }
  }

  return {
    id: found.id,
    slug: found.slug,
    title: found.title,
    summary: found.summary,
    createdAt: found.createdAt.toISOString(),
    updatedAt: found.updatedAt.toISOString(),
    affairs: found.affairs.map((a) => ({
      id: a.id,
      publicId: a.publicId,
      slug: a.slug,
      title: a.title,
      status: a.status,
      involvement: a.involvement,
      publicationStatus: a.publicationStatus,
      politician: a.politician,
    })),
    articles: [...articles.values()].sort((x, y) => y.publishedAt.localeCompare(x.publishedAt)),
    decisions: [...decisions.values()].sort((x, y) =>
      (y.decisionDate ?? "").localeCompare(x.decisionDate ?? "")
    ),
  };
}

export type AffairCaseDetail = NonNullable<Awaited<ReturnType<typeof getAffairCaseDetail>>>;
export type AffairCaseListItem = Awaited<ReturnType<typeof listAffairCases>>[number];
