import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma";
import { lireBureaux } from "@/lib/api/elections-agregees";
import { participationRate } from "@/services/sync/presidentielle-communes";
import {
  ajouterCandidats,
  ajouterGeneraux,
  conclure,
  creerAgregation,
  type IdentiteCandidat,
  type PlanAgrege,
} from "@/services/sync/resultats-agreges-plan";

/**
 * Import of the results by commune from the aggregated elections dataset (Territoires v2, lot D).
 * Preview by default; the write replaces one round of one election in a single transaction, so
 * running it twice leaves the same rows. Purges no cache.
 */

/** The candidacy a candidate of the ballot belongs to, as it is stored. */
export interface CandidatureCible {
  /** Stable within one election: two runs give the same key to the same candidacy. */
  cle: string;
  candidateName: string;
  listName: string | null;
  /** Nuance given by the ministry of the Interior, as the 2024 legislative rows already hold it. */
  partyLabel: string | null;
  constituencyCode: string | null;
  constituencyName: string | null;
}

type Rattachement = (c: IdentiteCandidat) => CandidatureCible;

/** European lists are national: the panel number names one list in every department. */
export const rattacherEuropeennes: Rattachement = (c) => {
  const nom = c.libelleEtenduListe ?? c.libelleAbregeListe ?? `Liste n° ${c.noPanneau}`;
  return {
    cle: `liste:${c.noPanneau}`,
    candidateName: nom,
    listName: nom,
    partyLabel: c.nuance,
    constituencyCode: null,
    constituencyName: null,
  };
};

export const RESULTATS_AGREGES: Record<
  string,
  { prefixe: string; tours: Array<1 | 2>; rattacher: Rattachement }
> = {
  "europeennes-2024": { prefixe: "2024_euro", tours: [1], rattacher: rattacherEuropeennes },
};

/** Key an existing candidacy is matched on: list name, else candidate name, and constituency. */
export const cleExistante = (c: {
  listName: string | null;
  candidateName: string;
  constituencyCode: string | null;
}) => `${c.constituencyCode ?? ""}|${c.listName ?? c.candidateName}`;

export interface Appariement {
  /** Plan candidate key → target key. */
  cibleParCandidat: Map<string, string>;
  /** Target key → existing candidacy id. */
  idParCible: Map<string, string>;
  aCreer: CandidatureCible[];
}

/**
 * Targets of the plan's candidates, matched with the candidacies already stored for the
 * election. Two stored candidacies on one key stop the import: which one the results belong to
 * cannot be told.
 */
export function apparier(
  candidats: IdentiteCandidat[],
  rattacher: Rattachement,
  existantes: Array<{
    id: string;
    listName: string | null;
    candidateName: string;
    constituencyCode: string | null;
  }>
): Appariement {
  const parCle = new Map<string, string>();
  for (const e of existantes) {
    const k = cleExistante(e);
    if (parCle.has(k)) throw new Error(`Deux candidatures existantes pour ${k}`);
    parCle.set(k, e.id);
  }
  const cibleParCandidat = new Map<string, string>();
  const cibles = new Map<string, CandidatureCible>();
  for (const c of candidats) {
    const cible = rattacher(c);
    cibleParCandidat.set(c.cle, cible.cle);
    cibles.set(cible.cle, cible);
  }
  const idParCible = new Map<string, string>();
  const aCreer: CandidatureCible[] = [];
  for (const cible of cibles.values()) {
    const id = parCle.get(cleExistante(cible));
    if (id) idParCible.set(cible.cle, id);
    else aCreer.push(cible);
  }
  return { cibleParCandidat, idParCible, aCreer };
}

export async function planifierTour(slug: string, tour: 1 | 2): Promise<PlanAgrege> {
  const config = RESULTATS_AGREGES[slug];
  if (!config) throw new Error(`Scrutin non pris en charge : ${slug}`);
  const idElection = `${config.prefixe}_t${tour}`;
  const communes = await db.commune.findMany({ select: { id: true } });
  const a = creerAgregation(idElection);
  for await (const lot of lireBureaux("general", idElection)) ajouterGeneraux(a, lot);
  for await (const lot of lireBureaux("candidats", idElection)) ajouterCandidats(a, lot);
  return conclure(a, new Set(communes.map((c) => c.id)));
}

const CHUNK = 5_000;

export async function ecrireTour(input: {
  electionId: string;
  slug: string;
  tour: 1 | 2;
  plan: PlanAgrege;
  appariement: Appariement;
}): Promise<{ candidaturesCreees: number; tours: number; resultats: number }> {
  const { electionId, slug, tour, plan, appariement } = input;
  return db.$transaction(
    async (tx) => {
      const idParCible = new Map(appariement.idParCible);
      for (const cible of appariement.aCreer) {
        const { cle, ...data } = cible;
        const cree = await tx.candidacy.create({
          data: { electionId, ...data },
          select: { id: true },
        });
        idParCible.set(cle, cree.id);
      }

      await tx.communeCandidacyResult.deleteMany({
        where: { round: tour, candidacy: { electionId } },
      });
      await tx.communeElectionRound.deleteMany({ where: { electionId, round: tour } });

      for (let i = 0; i < plan.tours.length; i += CHUNK) {
        await tx.communeElectionRound.createMany({
          data: plan.tours.slice(i, i + CHUNK).map((t) => ({
            communeId: t.codeCommune,
            electionId,
            round: tour,
            registeredVoters: t.inscrits,
            actualVoters: t.votants,
            participationRate: new Prisma.Decimal(participationRate(t.votants, t.inscrits)),
            blankVotes: t.blancs,
            nullVotes: t.nuls,
            validVotes: t.exprimes,
          })),
        });
      }
      for (let i = 0; i < plan.resultats.length; i += CHUNK) {
        await tx.communeCandidacyResult.createMany({
          data: plan.resultats.slice(i, i + CHUNK).map((r) => ({
            communeId: r.codeCommune,
            candidacyId: idParCible.get(appariement.cibleParCandidat.get(r.cle)!)!,
            round: tour,
            votes: r.voix,
          })),
        });
      }

      await tx.syncMetadata.upsert({
        where: { sourceKey: `resultats-agreges:${slug}:t${tour}` },
        create: {
          sourceKey: `resultats-agreges:${slug}:t${tour}`,
          lastSyncAt: new Date(),
          itemCount: plan.resultats.length,
        },
        update: { lastSyncAt: new Date(), itemCount: plan.resultats.length },
      });
      return {
        candidaturesCreees: appariement.aCreer.length,
        tours: plan.tours.length,
        resultats: plan.resultats.length,
      };
    },
    { timeout: 20 * 60_000, maxWait: 30_000 }
  );
}
