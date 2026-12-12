import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import { getPublishedAffairWhere } from "@/lib/affairs/public-filters";

export function getAffairRepliesTag(affairId: string) {
  return `affair-replies:${affairId}`;
}

export async function getPublishedAffairReplies(affairId: string) {
  "use cache";
  cacheLife("synced");
  cacheTag("affairs", getAffairRepliesTag(affairId));

  // Replies are filed against one publication. Keep the whole record accessible.
  // If a fiche reaches 20 replies, consider permalinks to keep its HTML bounded.
  return db.affairReply.findMany({
    where: {
      affairId,
      publishedAt: { not: null },
      affair: { ...getPublishedAffairWhere(), politician: PUBLIC_POLITICIAN_WHERE },
    },
    select: { id: true, author: true, text: true, publishedAt: true },
    orderBy: [{ publishedAt: "asc" }, { id: "asc" }],
  });
}
