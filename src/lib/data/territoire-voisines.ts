import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { TERRITOIRE_COMMUNE_MIN_POPULATION } from "@/lib/seo/territoire-robots";

/**
 * Nearest communes of the same department, for the « Communes proches » links of a commune page.
 * Only communes whose own page can be indexed (population threshold), so the links lead to real
 * content. Bounded: one indexed scan of the department (a few hundred rows at most, ~10 ms), a
 * fixed number of results, cached with the page's data.
 */

export const COMMUNES_VOISINES_LIMITE = 6;

export interface CommuneVoisine {
  inseeCode: string;
  name: string;
}

export async function getCommunesVoisines(insee: string): Promise<CommuneVoisine[]> {
  "use cache";
  cacheLife("synced");
  cacheTag("territoires", `territoire:${insee}`);

  // Flat-earth distance with the longitude scaled by the latitude: exact enough to rank
  // neighbours inside one department.
  return db.$queryRaw<CommuneVoisine[]>`
    SELECT c.id AS "inseeCode", c.name
    FROM "Commune" c
    JOIN "Commune" o ON o.id = ${insee}
    WHERE c."departmentCode" = o."departmentCode"
      AND c.id <> o.id
      AND c.latitude IS NOT NULL AND c.longitude IS NOT NULL
      AND o.latitude IS NOT NULL AND o.longitude IS NOT NULL
      AND c.population >= ${TERRITOIRE_COMMUNE_MIN_POPULATION}
    ORDER BY power(c.latitude - o.latitude, 2)
      + power((c.longitude - o.longitude) * cos(radians(o.latitude)), 2)
    LIMIT ${COMMUNES_VOISINES_LIMITE}
  `;
}
