import { cacheLife, cacheTag } from "next/cache";
import { hoteHttps } from "@/config/veille-sources";
import { db } from "@/lib/db";
import { parseEvenementPayload } from "@/lib/territoires/evenements";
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
}

export interface RendezVousCandidat {
  /** True while a meeting is still to come: the cards are then the nearest ones. */
  aVenir: boolean;
  cartes: RendezVous[];
  /** Meetings to come, cards included. */
  totalAVenir: number;
  /** Past meetings, listed folded under the cards to come. Empty when the cards are the past. */
  passes: RendezVous[];
  /** One entry per site cited by what is shown: the campaign's, and the press that confirmed. */
  sources: { label: string; url: string }[];
}

/** Cards shown, to come or past. */
export const RENDEZ_VOUS_CARTES = 3;
/** Past meetings kept under the cards to come. */
export const RENDEZ_VOUS_PASSES = 5;
/** Without a meeting to come, the block lasts this long after the latest one. */
export const RENDEZ_VOUS_JOURS = 60;

const SELECT = {
  id: true,
  type: true,
  occurredOn: true,
  payload: true,
  territoryCode: true,
  sourceUrl: true,
} as const;

export async function getRendezVousCandidat(
  candidacyId: string
): Promise<RendezVousCandidat | null> {
  "use cache";
  cacheLife("synced");
  cacheTag(rendezVousTag(candidacyId));

  // Both reads walk the (candidacyId, status, occurredOn) index, a few rows each.
  const jour = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  const publie = { candidacyId, status: "PUBLISHED", type: "RENDEZ_VOUS_CANDIDAT" } as const;
  const [prochains, totalAVenir, anciens] = await Promise.all([
    db.territoireEvenement.findMany({
      where: { ...publie, occurredOn: { gte: jour } },
      orderBy: { occurredOn: "asc" },
      take: RENDEZ_VOUS_CARTES,
      select: SELECT,
    }),
    db.territoireEvenement.count({ where: { ...publie, occurredOn: { gte: jour } } }),
    db.territoireEvenement.findMany({
      where: { ...publie, occurredOn: { lt: jour } },
      orderBy: { occurredOn: "desc" },
      take: RENDEZ_VOUS_PASSES,
      select: SELECT,
    }),
  ]);

  const sources = new Map<string, string>();
  const lire = (rows: typeof prochains): RendezVous[] =>
    rows.flatMap((row) => {
      const evenement = parseEvenementPayload(row.type, row.payload);
      if (evenement?.type !== "RENDEZ_VOUS_CANDIDAT" || !row.territoryCode) return [];
      for (const url of [row.sourceUrl, evenement.confirme ? evenement.presseUrl : undefined]) {
        const hote = url ? hoteHttps(url) : null;
        if (url && hote && !sources.has(hote)) sources.set(hote, url);
      }
      const departement = departementDeLaCommune(row.territoryCode);
      return [
        {
          id: row.id,
          date: row.occurredOn.toISOString().slice(0, 10),
          forme: evenement.forme,
          confirme: evenement.confirme,
          commune: {
            nom: departement ? `${evenement.lieu} (${departement})` : evenement.lieu,
            href: territoireCommunePath(row.territoryCode, evenement.lieu),
          },
        },
      ];
    });

  const aVenir = lire(prochains);
  if (aVenir.length > 0) {
    const passes = lire(anciens);
    return { aVenir: true, cartes: aVenir, totalAVenir, passes, sources: liste(sources) };
  }
  // Nothing to come: the latest meetings stay for a while, then the block goes.
  const limite = new Date(jour.getTime() - RENDEZ_VOUS_JOURS * 86_400_000);
  if (!anciens[0] || anciens[0].occurredOn < limite) return null;
  const cartes = lire(anciens.slice(0, RENDEZ_VOUS_CARTES));
  if (cartes.length === 0) return null;
  return { aVenir: false, cartes, totalAVenir: 0, passes: [], sources: liste(sources) };
}

const liste = (sources: Map<string, string>) =>
  [...sources].map(([label, url]) => ({ label, url }));
