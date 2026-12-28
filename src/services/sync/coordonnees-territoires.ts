import { fetchFichesAnnuaire } from "@/lib/api/annuaire-administration";
import { isMissingTableError } from "@/lib/data/commune-population";
import { db } from "@/lib/db";
import {
  ficheParTerritoire,
  lireFicheAnnuaire,
  planCoordonnees,
  type FicheAnnuaire,
} from "@/lib/territoires/coordonnees";

/**
 * Contact details of the town halls, departmental councils and regional councils, from the
 * Annuaire de l'administration into `TerritoireCoordonnees`. One read of the directory, then a
 * write for the only sheets it changed since the stored copy: a second run on the same directory
 * writes nothing. No cache is purged: the pages are read again within a day, and a telephone
 * number does not need to be on the site sooner.
 */

/** A read that kept fewer sheets than this share of the stored ones is refused whole. */
const MIN_COVERAGE = 0.9;
const BATCH = 1000;

export interface CoordonneesReport {
  dryRun: boolean;
  /** False until the manual SQL has created the table. */
  tableReady: boolean;
  lignesSource: number;
  fichesRetenues: number;
  /** Territories with several sheets and none to prefer (`COM:35163`): left without a sheet. */
  ambigues: string[];
  /** Sheets of a commune code the base does not hold (arrondissements, merged communes). */
  codesInconnus: number;
  enBase: number;
  aEcrire: number;
  inchangees: number;
  aRetirer: string[];
  ecrites: number;
  retirees: number;
}

async function readStored(): Promise<Map<string, { ficheId: string; modifieLe: string }> | null> {
  try {
    const rows = await db.territoireCoordonnees.findMany({
      // Bounded by the number of communes, departments and regions (about 35 000 rows).
      select: { territoryType: true, territoryCode: true, ficheId: true, sourceModifiedAt: true },
    });
    return new Map(
      rows.map((r) => [
        `${r.territoryType}:${r.territoryCode}`,
        { ficheId: r.ficheId, modifieLe: r.sourceModifiedAt.toISOString() },
      ])
    );
  } catch (error) {
    if (isMissingTableError(error)) return null;
    throw error;
  }
}

async function writeFiches(fiches: readonly FicheAnnuaire[]): Promise<number> {
  let ecrites = 0;
  for (let i = 0; i < fiches.length; i += BATCH) {
    const lot = fiches.slice(i, i + BATCH);
    ecrites += await db.$executeRaw`
      INSERT INTO "TerritoireCoordonnees"
        ("territoryType", "territoryCode", "ficheId", "fiche", "sourceModifiedAt", "importedAt")
      SELECT v.niveau::"RepereTerritoryType", v.code, v.fiche_id, v.fiche::jsonb,
             v.modifie_le::timestamptz, now()
      FROM unnest(
        ${lot.map((f) => f.niveau)}::text[],
        ${lot.map((f) => f.code)}::text[],
        ${lot.map((f) => f.ficheId)}::text[],
        ${lot.map((f) => JSON.stringify(f.fiche))}::text[],
        ${lot.map((f) => f.modifieLe)}::text[]
      ) AS v(niveau, code, fiche_id, fiche, modifie_le)
      ON CONFLICT ("territoryType", "territoryCode") DO UPDATE SET
        "ficheId" = EXCLUDED."ficheId",
        "fiche" = EXCLUDED."fiche",
        "sourceModifiedAt" = EXCLUDED."sourceModifiedAt",
        "importedAt" = EXCLUDED."importedAt"`;
  }
  return ecrites;
}

export async function syncCoordonneesTerritoires(
  options: { dryRun: boolean } = { dryRun: true }
): Promise<CoordonneesReport> {
  const lignes = await fetchFichesAnnuaire();
  const communes = await db.commune.findMany({ select: { id: true, name: true } });
  const noms = new Map(communes.map((c) => [c.id, c.name]));

  const lues = lignes.map(lireFicheAnnuaire).filter((f): f is FicheAnnuaire => f !== null);
  // A sheet is attached to a commune the site has a page for, never to another code.
  const connues = lues.filter((f) => f.niveau !== "COM" || noms.has(f.code));
  const { retenues, ambigues } = ficheParTerritoire(connues, noms);

  const stored = await readStored();
  const plan = planCoordonnees(retenues, stored ?? new Map());
  const report: CoordonneesReport = {
    dryRun: options.dryRun,
    tableReady: stored !== null,
    lignesSource: lignes.length,
    fichesRetenues: retenues.length,
    ambigues,
    codesInconnus: lues.length - connues.length,
    enBase: stored?.size ?? 0,
    aEcrire: plan.aEcrire.length,
    inchangees: plan.inchangees,
    aRetirer: plan.aRetirer,
    ecrites: 0,
    retirees: 0,
  };
  if (options.dryRun) return report;

  if (!stored) throw new Error('Table "TerritoireCoordonnees" absente : appliquer le SQL manuel.');
  // A truncated export would empty the pages of the territories it lost.
  if (stored.size > 0 && retenues.length < stored.size * MIN_COVERAGE) {
    throw new Error(
      `Annuaire trop partiel (${retenues.length} fiches pour ${stored.size} en base) : refusé.`
    );
  }

  report.ecrites = await writeFiches(plan.aEcrire);
  for (let i = 0; i < plan.aRetirer.length; i += BATCH) {
    const lot = plan.aRetirer.slice(i, i + BATCH);
    report.retirees += await db.$executeRaw`
      DELETE FROM "TerritoireCoordonnees"
      WHERE "territoryType"::text || ':' || "territoryCode" = ANY(${lot}::text[])`;
  }
  return report;
}
