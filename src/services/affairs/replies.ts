import { db, type DbTransactionClient } from "@/lib/db";
import { PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import type { RequestMeta } from "@/lib/security/audit";
import type { AffairReplyDraft, AffairReplyUpdate } from "@/lib/security/schemas/affair-reply";
import { getPublishedAffairWhere } from "@/lib/affairs/public-filters";

function getReplyFields(input: AffairReplyDraft) {
  return {
    author: input.author,
    text: input.text,
    receivedAt: input.receivedAt ? new Date(input.receivedAt) : null,
  };
}

function getAuditData(affairId: string, replyId: string, operation: string, meta: RequestMeta) {
  return {
    action: operation === "create" ? "CREATE" : "UPDATE",
    entityType: "AffairReply",
    entityId: replyId,
    changes: { operation, affairId },
    ipAddress: meta.ip,
    userAgent: meta.userAgent,
  };
}

async function lockAffairForReplyWrite(tx: DbTransactionClient, affairId: string) {
  await tx.$queryRaw`SELECT id FROM "Affair" WHERE id = ${affairId} FOR UPDATE`;
}

export async function createAffairReply(
  affairId: string,
  input: AffairReplyDraft,
  meta: RequestMeta
) {
  return db.$transaction(async (tx) => {
    const affair = await tx.affair.findUnique({ where: { id: affairId }, select: { id: true } });
    if (!affair) return null;

    const reply = await tx.affairReply.create({ data: { affairId, ...getReplyFields(input) } });
    await tx.auditLog.create({ data: getAuditData(affairId, reply.id, "create", meta) });
    return reply.id;
  });
}

export async function updateAffairReply(
  affairId: string,
  input: AffairReplyUpdate,
  meta: RequestMeta
) {
  return db.$transaction(async (tx) => {
    const reply = await tx.affairReply.findFirst({
      where: { id: input.replyId, affairId },
      select: { id: true, author: true, text: true, publishedAt: true },
    });
    if (!reply) return { status: "missing" } as const;

    const publishing = input.action === "publish";
    if (publishing && reply.publishedAt) return { status: "conflict" } as const;

    const publicChanged =
      publishing ||
      (reply.publishedAt !== null && (reply.author !== input.author || reply.text !== input.text));
    // Merging locks the parent before transferring replies. Use the same lock order here.
    if (publicChanged) await lockAffairForReplyWrite(tx, affairId);

    if (publishing) {
      const publicAffair = await tx.affair.findFirst({
        where: { id: affairId, ...getPublishedAffairWhere(), politician: PUBLIC_POLITICIAN_WHERE },
        select: { id: true },
      });
      if (!publicAffair) return { status: "private_affair" } as const;
    }

    const now = new Date();
    const result = await tx.affairReply.updateMany({
      where: { id: reply.id, affairId, version: input.version },
      data: {
        ...getReplyFields(input),
        ...(publishing ? { publishedAt: now } : {}),
        version: { increment: 1 },
      },
    });
    if (result.count !== 1) return { status: "conflict" } as const;

    if (publicChanged) {
      await tx.affair.update({ where: { id: affairId }, data: { updatedAt: now } });
    }
    await tx.auditLog.create({
      data: getAuditData(affairId, reply.id, input.action, meta),
    });
    return { status: "ok", publicChanged } as const;
  });
}

export async function transferRepliesOnMerge(
  tx: DbTransactionClient,
  keepId: string,
  removeId: string
) {
  // Lock the parent so an insert cannot slip between the transfer and the cascading delete.
  await lockAffairForReplyWrite(tx, removeId);
  const { count } = await tx.affairReply.updateMany({
    where: { affairId: removeId },
    data: { affairId: keepId },
  });
  return count;
}
