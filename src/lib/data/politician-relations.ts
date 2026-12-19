import { cache } from "react";
import { db } from "@/lib/db";

/** Identity shown at the top of `/politiques/[slug]/relations`. One read per request. */
export const getPoliticianBasic = cache(async function getPoliticianBasic(slug: string) {
  return db.politician.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      fullName: true,
      photoUrl: true,
      currentParty: {
        select: { shortName: true, color: true },
      },
    },
  });
});
