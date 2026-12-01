import { VEILLE_PORTAILS } from "@/config/veille-portails";
import { fetchLignesPortail } from "@/lib/api/portail-donnees";
import { db } from "@/lib/db";
import { CONTEXTE_JOURS, decaler, evenementsDuPortail } from "@/lib/territoires/seances-portail";
import {
  creerBrouillonVeille,
  veilleDedupeKey,
  type VeilleBrouillon,
} from "@/lib/territoires/veille";

/**
 * Plenary sessions and initial budgets read on the open-data portals of the collectivities
 * (Territoires v2, D27). Every fact is written as a DRAFT through the same service as the watch
 * and the admin form, and is published by a person in /admin/territoires/veille. Running it
 * again writes nothing twice: the idempotence key is the territory, the type and the day's link.
 * Only the last 60 days are read by default: taking in the past is a decision of its own.
 */

export interface SeancesPortailsResult {
  portailsLus: number;
  portailsEnErreur: string[];
  /** Facts the rule kept, with what became of each. */
  evenements: Array<VeilleBrouillon & { issue: "NOUVEAU" | "DEJA_EN_BASE" | "ECRIT" | "REFUSE" }>;
  written: number;
}

const META = { ip: "synchro", userAgent: "sync-seances-portails" };
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function syncSeancesPortails(
  options: { dryRun: boolean; depuis?: Date; pauseMs?: number } = { dryRun: true }
): Promise<SeancesPortailsResult> {
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const depuis = (options.depuis ?? new Date(Date.now() - 60 * 86_400_000))
    .toISOString()
    .slice(0, 10);
  const result: SeancesPortailsResult = {
    portailsLus: 0,
    portailsEnErreur: [],
    evenements: [],
    written: 0,
  };

  const trouves: VeilleBrouillon[] = [];
  for (const fiche of VEILLE_PORTAILS) {
    try {
      // Read a few days before the window: a session that began before it is not a new one.
      const lignes = await fetchLignesPortail(fiche, decaler(depuis, -CONTEXTE_JOURS));
      trouves.push(...evenementsDuPortail(fiche, lignes, aujourdhui, depuis));
      result.portailsLus++;
    } catch (error) {
      result.portailsEnErreur.push(`${fiche.portail} : ${String(error)}`);
    }
    await pause(options.pauseMs ?? 500);
  }

  const existants = new Set(
    (
      await db.territoireEvenement.findMany({
        where: { dedupeKey: { in: trouves.map(veilleDedupeKey) } },
        select: { dedupeKey: true },
      })
    ).map((e) => e.dedupeKey)
  );

  for (const evenement of trouves) {
    if (existants.has(veilleDedupeKey(evenement))) {
      result.evenements.push({ ...evenement, issue: "DEJA_EN_BASE" });
    } else if (options.dryRun) {
      result.evenements.push({ ...evenement, issue: "NOUVEAU" });
    } else {
      const { statut } = await creerBrouillonVeille(evenement, META, "synchro");
      if (statut === "CREE") result.written++;
      result.evenements.push({
        ...evenement,
        issue: statut === "CREE" ? "ECRIT" : statut === "DEJA_CONNU" ? "DEJA_EN_BASE" : "REFUSE",
      });
    }
  }
  return result;
}
