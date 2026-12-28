import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { isMissingTableError } from "@/lib/data/commune-population";
import {
  ficheCoordonneesSchema,
  type CoordonneesNiveau,
  type FicheCoordonnees,
} from "@/lib/territoires/coordonnees";

/**
 * Reader of the official contact details of one territory (`TerritoireCoordonnees`). One row by
 * its primary key. Null while the directory gives no sheet for it: the page then keeps its
 * general text.
 */

export interface CoordonneesTerritoire {
  fiche: FicheCoordonnees;
  /** ISO date (yyyy-mm-dd) of the last change of the sheet in the directory. */
  modifieLe: string;
}

export async function getCoordonneesTerritoire(
  niveau: CoordonneesNiveau,
  code: string
): Promise<CoordonneesTerritoire | null> {
  "use cache";
  cacheLife("synced");
  // Same tags as the other readers of a territory page (territoire-fil.ts).
  cacheTag("territoires", niveau === "REG" ? `territoire:region-${code}` : `territoire:${code}`);

  let row;
  try {
    row = await db.territoireCoordonnees.findUnique({
      where: { territoryType_territoryCode: { territoryType: niveau, territoryCode: code } },
      select: { fiche: true, sourceModifiedAt: true },
    });
  } catch (error) {
    // The code can ship before prisma/migrations/manual/2026-12-28-territoire-coordonnees.sql.
    if (isMissingTableError(error)) return null;
    throw error;
  }
  if (!row) return null;
  // A stored sheet that no longer matches the schema is not shown.
  const fiche = ficheCoordonneesSchema.safeParse(row.fiche);
  if (!fiche.success) return null;
  return { fiche: fiche.data, modifieLe: row.sourceModifiedAt.toISOString().slice(0, 10) };
}
