import { beforeEach, describe, expect, it, vi } from "vitest";

const tx = vi.hoisted(() => ({
  affair: { findUnique: vi.fn(), findFirst: vi.fn() },
  affairReply: { create: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
  auditLog: { create: vi.fn() },
}));

vi.mock("@/lib/db", () => ({
  db: { $transaction: (fn: (value: typeof tx) => unknown) => fn(tx) },
}));

import { createAffairReply, updateAffairReply } from "../replies";
import { affairReplyDraftSchema } from "@/lib/security/schemas/affair-reply";

const draft = {
  author: "Auteur",
  text: "Premier paragraphe.\n\nDeuxième paragraphe.",
  receivedAt: null,
};
const input = { ...draft, replyId: "reply-1", version: 3, action: "publish" as const };
const meta = { ip: "127.0.0.1", userAgent: "test" };

beforeEach(() => {
  vi.clearAllMocks();
  tx.affair.findUnique.mockResolvedValue({ id: "affair-1" });
  tx.affair.findFirst.mockResolvedValue({ id: "affair-1" });
  tx.affairReply.create.mockResolvedValue({ id: "reply-1" });
  tx.affairReply.findFirst.mockResolvedValue({ id: "reply-1", publishedAt: null });
  tx.affairReply.updateMany.mockResolvedValue({ count: 1 });
});

describe("Affair replies", () => {
  it("stores the signed text verbatim as a draft and audits metadata only", async () => {
    const original = { ...draft, text: `\n${draft.text}\n` };
    const validated = affairReplyDraftSchema.parse(original);

    await expect(createAffairReply("affair-1", validated, meta)).resolves.toBe("reply-1");
    expect(tx.affairReply.create).toHaveBeenCalledWith({
      data: { affairId: "affair-1", ...original },
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ changes: { operation: "create", affairId: "affair-1" } }),
    });
  });

  it("does not publish against an affair that cannot be read publicly", async () => {
    tx.affair.findFirst.mockResolvedValueOnce(null);

    await expect(updateAffairReply("affair-1", input, meta)).resolves.toEqual({
      status: "private_affair",
    });
    expect(tx.affairReply.updateMany).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it("checks reply ownership and version before publishing the submitted text", async () => {
    await expect(updateAffairReply("affair-1", input, meta)).resolves.toEqual({
      status: "ok",
      publicChanged: true,
    });
    expect(tx.affairReply.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "reply-1", affairId: "affair-1" },
      })
    );
    expect(tx.affairReply.updateMany).toHaveBeenCalledWith({
      where: { id: "reply-1", affairId: "affair-1", version: 3 },
      data: { ...draft, publishedAt: expect.any(Date), version: { increment: 1 } },
    });
  });

  it("does not audit a write rejected due to a conflicting version", async () => {
    tx.affairReply.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(updateAffairReply("affair-1", input, meta)).resolves.toEqual({
      status: "conflict",
    });
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it("keeps the first publication date when updating a public reply", async () => {
    tx.affairReply.findFirst.mockResolvedValueOnce({
      id: "reply-1",
      publishedAt: new Date("2026-12-11T12:00:00Z"),
    });

    await expect(
      updateAffairReply("affair-1", { ...input, action: "save" }, meta)
    ).resolves.toEqual({
      status: "ok",
      publicChanged: true,
    });
    expect(tx.affairReply.updateMany).toHaveBeenCalledWith({
      where: { id: "reply-1", affairId: "affair-1", version: 3 },
      data: { ...draft, version: { increment: 1 } },
    });
  });
});
