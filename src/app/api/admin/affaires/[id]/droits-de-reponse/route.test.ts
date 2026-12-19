import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ updateAffairReply: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag: h.revalidateTag }));
vi.mock("@/lib/api/with-admin-auth", () => ({ withAdminAuth: (handler: unknown) => handler }));
vi.mock("@/services/affairs/replies", () => ({
  createAffairReply: vi.fn(),
  updateAffairReply: h.updateAffairReply,
}));

import { PATCH } from "./route";

function request() {
  return new NextRequest("https://poligraph.fr/api/admin/affaires/affair-1/droits-de-reponse", {
    method: "PATCH",
    body: JSON.stringify({
      replyId: "reply-1",
      version: 0,
      action: "save",
      author: "Auteur",
      text: "Texte signé",
      receivedAt: null,
    }),
  });
}

const context = { params: Promise.resolve({ id: "affair-1" }) };

beforeEach(() => vi.clearAllMocks());

it("expires the cache shared by the public reply, the affair and the sitemap", async () => {
  h.updateAffairReply.mockResolvedValueOnce({ status: "ok", publicChanged: true });

  expect((await PATCH(request(), context)).status).toBe(200);
  expect(h.revalidateTag).toHaveBeenCalledExactlyOnceWith("affairs", { expire: 0 });
});

it("keeps the public caches for a change limited to private data", async () => {
  h.updateAffairReply.mockResolvedValueOnce({ status: "ok", publicChanged: false });

  expect((await PATCH(request(), context)).status).toBe(200);
  expect(h.revalidateTag).not.toHaveBeenCalled();
});
