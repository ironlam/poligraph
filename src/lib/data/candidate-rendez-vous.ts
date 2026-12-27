import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { isEvenementSourceUrl, parseEvenementPayload } from "@/lib/territoires/evenements";
import { territoireCommunePath } from "@/lib/territoires/paths";
import { departementDeLaCommune, rendezVousTag } from "@/lib/territoires/rendez-vous-liens";

/**
 * Reader of the public meetings shown on a candidate's fiche (Territoires v2, D30). One candidacy
 * per call. A candidate without a published meeting gets `null`, and the fiche then shows no
 * block at all: the absence of a meeting is never stated.
 */

export interface RendezVous {
  id: string;
  /** ISO day (yyyy-mm-dd). */
  date: string;
  forme: "REUNION_PUBLIQUE" | "MEETING" | "DEPLACEMENT";
  confirme: boolean;
  /** "Le Havre (Seine-Maritime)" and the page of the commune. */
  commune: { nom: string; href: string };
  /** The page of the campaign site that announces this meeting. */
  annonceUrl: string;
  /** The press article that confirmed this meeting, when one did. */
  presseUrl: string | null;
  /** Whose meeting it is, on a page that is not the candidate's own. */
  candidat?: { nom: string; href: string | null };
}

export interface BlocRendezVous {
  /** True while a meeting is still to come: the cards are then the nearest ones. */
  aVenir: boolean;
  cartes: RendezVous[];
  /** Meetings to come after the cards, listed folded. */
  suite?: RendezVous[];
  /** Meetings to come, cards included. */
  totalAVenir: number;
  /** Past meetings, listed folded under the cards to come. Empty when the cards are the past. */
  passes: RendezVous[];
}

/** Cards shown, to come or past. */
export const RENDEZ_VOUS_CARTES = 3;
/** Past meetings kept under the cards to come. */
export const RENDEZ_VOUS_PASSES = 5;
/** Without a meeting to come, the block lasts this long after the latest one. */
export const RENDEZ_VOUS_JOURS = 60;
/** Published meetings read for one candidacy, the latest dates first. */
const RENDEZ_VOUS_LUS = 60;

/**
 * The block of one candidate on a given day. What is "to come" flips on the clock, so the clock
 * is read here, outside the cached rows (AGENTS.md, caching strategy): a cached entry never
 * keeps the verdict of the day it was built.
 */
export async function getRendezVousCandidat(
  candidacyId: string,
  aujourdhui: string = new Date().toISOString().slice(0, 10)
): Promise<BlocRendezVous | null> {
  return blocRendezVous(await loadRendezVousPublies(candidacyId), aujourdhui);
}

/** Pure: `publies` is sorted latest date first, `aujourdhui` is an ISO day. */
export function blocRendezVous(publies: RendezVous[], aujourdhui: string): BlocRendezVous | null {
  const passes = publies.filter((r) => r.date < aujourdhui);
  // Nearest first.
  const prochains = publies.filter((r) => r.date >= aujourdhui).reverse();
  if (prochains.length > 0) {
    return {
      aVenir: true,
      cartes: prochains.slice(0, RENDEZ_VOUS_CARTES),
      totalAVenir: prochains.length,
      passes: passes.slice(0, RENDEZ_VOUS_PASSES),
    };
  }
  // Nothing to come: the latest meetings stay for a while, then the block goes.
  const limite = new Date(Date.parse(`${aujourdhui}T00:00:00Z`) - RENDEZ_VOUS_JOURS * 86_400_000)
    .toISOString()
    .slice(0, 10);
  if (!passes[0] || passes[0].date < limite) return null;
  return { aVenir: false, cartes: passes.slice(0, RENDEZ_VOUS_CARTES), totalAVenir: 0, passes: [] };
}

/** One bounded walk of the (candidacyId, status, occurredOn) index. No clock in here. */
async function loadRendezVousPublies(candidacyId: string): Promise<RendezVous[]> {
  "use cache";
  cacheLife("synced");
  cacheTag(rendezVousTag(candidacyId));

  const rows = await db.territoireEvenement.findMany({
    where: { candidacyId, status: "PUBLISHED", type: "RENDEZ_VOUS_CANDIDAT" },
    orderBy: { occurredOn: "desc" },
    take: RENDEZ_VOUS_LUS,
    select: RENDEZ_VOUS_SELECT,
  });
  return rows.flatMap((row) => versRendezVous(row)?.rendezVous ?? []);
}

/** Columns `versRendezVous` needs. */
export const RENDEZ_VOUS_SELECT = {
  id: true,
  type: true,
  occurredOn: true,
  payload: true,
  territoryCode: true,
  sourceUrl: true,
} as const;

/**
 * One published row as a meeting, with the name of the candidate as the candidacy writes it. Null
 * when the payload no longer matches its schema or the source is not a plain https link.
 */
export function versRendezVous(row: {
  id: string;
  type: string;
  occurredOn: Date;
  payload: unknown;
  territoryCode: string | null;
  sourceUrl: string;
}): { nom: string; rendezVous: RendezVous } | null {
  const evenement = parseEvenementPayload(row.type, row.payload);
  if (evenement?.type !== "RENDEZ_VOUS_CANDIDAT" || !row.territoryCode) return null;
  if (!isEvenementSourceUrl(row.sourceUrl)) return null;
  const departement = departementDeLaCommune(row.territoryCode);
  return {
    nom: evenement.nom,
    rendezVous: {
      id: row.id,
      date: row.occurredOn.toISOString().slice(0, 10),
      forme: evenement.forme,
      confirme: evenement.confirme,
      commune: {
        nom: departement ? `${evenement.lieu} (${departement})` : evenement.lieu,
        href: territoireCommunePath(row.territoryCode, evenement.lieu),
      },
      annonceUrl: row.sourceUrl,
      presseUrl: (evenement.confirme && evenement.presseUrl) || null,
    },
  };
}
