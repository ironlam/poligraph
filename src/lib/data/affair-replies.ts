import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import { getPublishedAffairWhere } from "@/lib/affairs/public-filters";
import { buildPublicAffairLookupWheres } from "@/lib/affairs/affair-lookup";

function publishedRepliesWhere(affairId: string) {
  return {
    affairId,
    publishedAt: { not: null },
    affair: { ...getPublishedAffairWhere(), politician: PUBLIC_POLITICIAN_WHERE },
  };
}

/** The indexable affair page only needs to know whether and how to label the link. */
export async function countPublishedAffairReplies(affairId: string) {
  "use cache";
  cacheLife("synced");
  cacheTag("affairs");

  return db.affairReply.count({ where: publishedRepliesWhere(affairId) });
}

export async function getPublishedAffairReplies(affairId: string) {
  "use cache";
  cacheLife("synced");
  cacheTag("affairs");

  return db.affairReply.findMany({
    where: publishedRepliesWhere(affairId),
    select: { id: true, author: true, text: true, publishedAt: true },
    orderBy: [{ publishedAt: "asc" }, { id: "asc" }],
  });
}

/** Same slug resolution as the public affair page, without loading the full fiche. */
export async function getPublicAffairForReplies(slugOrId: string) {
  "use cache";
  cacheLife("synced");
  cacheTag("affairs");

  for (const where of buildPublicAffairLookupWheres(slugOrId)) {
    const affair = await db.affair.findFirst({
      where: { ...where, ...getPublishedAffairWhere(), politician: PUBLIC_POLITICIAN_WHERE },
      select: { id: true, slug: true, title: true },
    });
    if (affair) return affair;
  }
  return null;
}
