import { db } from "@/lib/db";
import { invalidateEntity } from "@/lib/cache";

/**
 * Refreshes the public pages a case change touches (#1479, lot 3): every current member
 * of the case, plus a fiche that just left it. Targeted on purpose, never the whole site:
 * a case holds a handful of fiches. Call only after the write committed.
 */
export async function invalidateAffairCasePages(caseId: string, extraAffairIds: string[] = []) {
  const rows = await db.affair.findMany({
    where: { OR: [{ caseId }, { id: { in: extraAffairIds } }] },
    select: { slug: true },
    take: 100,
  });
  for (const { slug } of rows) invalidateEntity("affair", slug);
}
