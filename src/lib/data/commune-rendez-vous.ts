import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import {
  RENDEZ_VOUS_SELECT,
  versRendezVous,
  type BlocRendezVous,
  type RendezVous,
} from "@/lib/data/candidate-rendez-vous";
import { ficheCandidatPath } from "@/lib/territoires/rendez-vous-liens";

/**
 * Reader of the public meetings to come in one commune (Territoires v2, D30). One commune per
 * call. A commune without a meeting to come gets `null`, and its page then shows no block at all.
 * Past meetings are not here: they belong to the fil of the commune (`territoire-fil.ts`).
 */

/** A meeting with what the order needs: the family name of the candidate. */
export interface RendezVousDeCommune extends RendezVous {
  candidat: { nom: string; nomDeFamille: string; href: string | null };
}

/** Lines shown, the others folded under them. */
export const RENDEZ_VOUS_COMMUNE_VISIBLES = 5;
/**
 * Published meetings read for one commune, the latest dates first, past ones included since the
 * query carries no clock. Measured on 2026-12-27: 60 meetings in 50 communes, Paris first with 6
 * (4 to come). Thirty times that still fits. Past 200, the nearest dates would be the ones left
 * out: bound the query by a date rounded to the month before a commune gets there.
 */
export const RENDEZ_VOUS_COMMUNE_LUS = 200;

/**
 * The block of one commune on a given day. The clock is read here, outside the cached rows
 * (AGENTS.md, caching strategy), as for the fiche of a candidate.
 */
export async function getRendezVousCommune(
  inseeCode: string,
  aujourdhui: string = new Date().toISOString().slice(0, 10)
): Promise<BlocRendezVous | null> {
  return blocRendezVousCommune(await loadRendezVousCommune(inseeCode), aujourdhui);
}

/**
 * Pure. A meeting stays to come until its day is over. Order: the date, then the name of the
 * candidate in alphabetical order. No other criterion, whoever the candidate is.
 */
export function blocRendezVousCommune(
  publies: RendezVousDeCommune[],
  aujourdhui: string
): BlocRendezVous | null {
  const prochains = publies
    .filter((r) => r.date >= aujourdhui)
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.candidat.nomDeFamille.localeCompare(b.candidat.nomDeFamille, "fr") ||
        a.candidat.nom.localeCompare(b.candidat.nom, "fr") ||
        a.id.localeCompare(b.id)
    );
  if (prochains.length === 0) return null;
  return {
    aVenir: true,
    cartes: prochains.slice(0, RENDEZ_VOUS_COMMUNE_VISIBLES),
    suite: prochains.slice(RENDEZ_VOUS_COMMUNE_VISIBLES),
    totalAVenir: prochains.length,
    passes: [],
  };
}

/**
 * One bounded walk of the (territoryType, territoryCode, status, occurredOn) index. No clock in
 * here. The tag is the one of the commune: `traiterRendezVous` refreshes it when a meeting of
 * this commune is published or confirmed, and no other commune is touched.
 */
async function loadRendezVousCommune(inseeCode: string): Promise<RendezVousDeCommune[]> {
  "use cache";
  cacheLife("synced");
  cacheTag(`territoire:${inseeCode}`);

  const rows = await db.territoireEvenement.findMany({
    where: {
      territoryType: "COM",
      territoryCode: inseeCode,
      status: "PUBLISHED",
      type: "RENDEZ_VOUS_CANDIDAT",
    },
    orderBy: { occurredOn: "desc" },
    take: RENDEZ_VOUS_COMMUNE_LUS,
    select: {
      ...RENDEZ_VOUS_SELECT,
      candidacy: { select: { politician: { select: { slug: true, lastName: true } } } },
    },
  });
  return rows.flatMap((row) => {
    const lu = versRendezVous(row);
    if (!lu) return [];
    const politician = row.candidacy?.politician;
    return [
      {
        ...lu.rendezVous,
        candidat: {
          nom: lu.nom,
          nomDeFamille: politician?.lastName ?? lu.nom,
          href: politician ? ficheCandidatPath(politician.slug) : null,
        },
      },
    ];
  });
}
