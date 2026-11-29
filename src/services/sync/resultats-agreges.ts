import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma";
import { resultatsAgregesSyncKey } from "@/config/elections-agregees";
import { getRegionForDepartment } from "@/config/regions";
import { lireBureaux } from "@/lib/api/elections-agregees";
import {
  fetchCirconscriptions,
  type CandidatCirconscription,
} from "@/lib/api/legislatives-circonscriptions";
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

/** Case and spacing ignored, accents kept: "Christophe MAÎTRE" as stored, as published. */
const normaliser = (nom: string) => nom.normalize("NFC").replace(/\s+/g, " ").trim().toUpperCase();

/**
 * Legislative candidates are attached to their constituency through the ministry's file of the
 * same round: panel numbers restart in each constituency and the aggregated dataset gives none.
 * A candidate missing from that file stops the import.
 */
export function rattacherLegislatives(circonscriptions: CandidatCirconscription[]): Rattachement {
  const cle = (dep: string, panneau: number, nom: string | null, prenom: string | null) =>
    `${dep}|${panneau}|${normaliser(nom ?? "")}|${normaliser(prenom ?? "")}`;
  const index = new Map<string, CandidatCirconscription>();
  for (const c of circonscriptions)
    index.set(cle(c.codeDepartement, c.noPanneau, c.nom, c.prenom), c);
  return (c) => {
    const trouve = index.get(cle(c.codeDepartement, c.noPanneau, c.nom, c.prenom));
    if (!trouve) {
      throw new Error(
        `Candidat absent du fichier par circonscription : ${c.codeDepartement}, panneau ${c.noPanneau}, ${c.prenom} ${c.nom}`
      );
    }
    const candidateName = `${trouve.prenom} ${trouve.nom}`;
    return {
      cle: `${trouve.constituencyCode}|${normaliser(candidateName)}`,
      candidateName,
      listName: null,
      partyLabel: c.nuance,
      constituencyCode: trouve.constituencyCode,
      constituencyName: trouve.constituencyName,
    };
  };
}

/**
 * A regional list runs in the whole region, with departmental sections. The dataset gives no list
 * name for 2021, only its head and the nuance: the list is named by its head, never by a name
 * written here. Corsica, Martinique and Guiana elect their single assembly the same day.
 */
export const rattacherRegionales: Rattachement = (c) => {
  const region = getRegionForDepartment(c.codeDepartement);
  if (!region) throw new Error(`Département sans région : ${c.codeDepartement}`);
  const candidateName = `${c.prenom ?? ""} ${c.nom ?? ""}`.trim();
  if (!candidateName)
    throw new Error(`Tête de liste sans nom : ${c.codeDepartement}, panneau ${c.noPanneau}`);
  const constituencyCode = `REG-${region.code}`;
  return {
    cle: `${constituencyCode}|${normaliser(candidateName)}`,
    candidateName,
    listName: null,
    partyLabel: c.nuance,
    constituencyCode,
    constituencyName: region.name,
  };
};

/**
 * A departmental pair runs in one canton, published as one string ("Mme CHMARA Patricia et M.
 * MATHIAS Patrick"), kept as published. The canton comes from the turnout row of the station.
 */
/**
 * One pair written two ways by the source (2021, canton 29-20): COLLONGES in round 1, COLLONGUES
 * in round 2, same panel, nuance and partner. Measured 2026-11-29: the only case out of 3 788.
 * The candidacy keeps the round 1 spelling, as published.
 */
const MEME_BINOME: Record<string, string> = {
  "CAN-2920|Mme COLLONGUES Sylvie et M. RIOU Thierry": "Mme COLLONGES Sylvie et M. RIOU Thierry",
};

export const rattacherDepartementales: Rattachement = (c) => {
  if (!c.binome || !c.perimetre || !c.libellePerimetre) {
    throw new Error(
      `Binôme sans nom ou sans canton : ${c.codeDepartement}, panneau ${c.noPanneau}, canton ${c.perimetre}`
    );
  }
  const constituencyCode = `CAN-${c.codeDepartement}${c.perimetre}`;
  const binome = MEME_BINOME[`${constituencyCode}|${c.binome}`] ?? c.binome;
  return {
    cle: `${constituencyCode}|${normaliser(binome)}`,
    candidateName: binome,
    listName: null,
    partyLabel: c.nuance,
    constituencyCode,
    constituencyName: c.libellePerimetre,
  };
};

export const RESULTATS_AGREGES: Record<
  string,
  { prefixe: string; tours: Array<1 | 2>; preparer: (tour: 1 | 2) => Promise<Rattachement> }
> = {
  "europeennes-2024": {
    prefixe: "2024_euro",
    tours: [1],
    preparer: async () => rattacherEuropeennes,
  },
  "legislatives-2024": {
    prefixe: "2024_legi",
    tours: [1, 2],
    preparer: async (tour) => rattacherLegislatives(await fetchCirconscriptions(tour)),
  },
  "regionales-2021": {
    prefixe: "2021_regi",
    tours: [1, 2],
    preparer: async () => rattacherRegionales,
  },
  "departementales-2021": {
    prefixe: "2021_dpmt",
    tours: [1, 2],
    preparer: async () => rattacherDepartementales,
  },
};

/** Key an existing candidacy is matched on: list name, else candidate name, and constituency. */
export const cleExistante = (c: {
  listName: string | null;
  candidateName: string;
  constituencyCode: string | null;
}) => `${c.constituencyCode ?? ""}|${normaliser(c.listName ?? c.candidateName)}`;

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
        where: { sourceKey: resultatsAgregesSyncKey(slug, tour) },
        create: {
          sourceKey: resultatsAgregesSyncKey(slug, tour),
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
