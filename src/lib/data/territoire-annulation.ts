import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { isEvenementSourceUrl, parseEvenementPayload } from "@/lib/territoires/evenements";

/** The source of an event; its link only when it is a plain https URL. */
function sourceDe(row: { sourceLabel: string; sourceUrl: string }): {
  label: string;
  url: string | null;
} {
  if (!isEvenementSourceUrl(row.sourceUrl)) return { label: row.sourceLabel, url: null };
  return { label: row.sourceLabel, url: row.sourceUrl };
}

/** The latest published annulment of a municipal election of the commune (#1662). */
export interface ElectionAnnuleeVue {
  electionLabel: string;
  juridiction: string;
  /** Day of the decision, YYYY-MM-DD. */
  decisionDate: string;
  definitive: boolean;
  /** Day of the partial election, YYYY-MM-DD, once set. */
  partielle: string | null;
  source: { label: string; url: string | null };
}

export async function getCommuneElectionAnnulee(
  inseeCode: string
): Promise<ElectionAnnuleeVue | null> {
  "use cache";
  cacheTag("territoires", `territoire:${inseeCode}`);
  cacheLife("synced");

  const row = await db.territoireEvenement.findFirst({
    where: {
      type: "ELECTION_ANNULEE",
      territoryType: "COM",
      territoryCode: inseeCode,
      status: "PUBLISHED",
    },
    orderBy: { occurredOn: "desc" },
    select: { occurredOn: true, payload: true, sourceLabel: true, sourceUrl: true },
  });
  if (!row) return null;

  const evenement = parseEvenementPayload("ELECTION_ANNULEE", row.payload);
  // A payload that does not match its schema is never shown.
  if (evenement?.type !== "ELECTION_ANNULEE") return null;

  return {
    electionLabel: evenement.electionLabel,
    juridiction: evenement.juridiction,
    decisionDate: row.occurredOn.toISOString().slice(0, 10),
    definitive: evenement.definitive,
    partielle: evenement.partielle,
    source: sourceDe(row),
  };
}

/** The special delegation administering the commune, while no mayor has been elected since. */
export interface DelegationSpecialeVue {
  /** Day the delegation took office, YYYY-MM-DD. */
  depuis: string;
  /** President of the delegation, as the prefect's order names them. Not a mayor. */
  president: string | null;
  /** Day of the partial election, YYYY-MM-DD, once set. */
  partielle: string | null;
  source: { label: string; url: string | null };
}

/**
 * The latest published special delegation of the commune, or null once a mayor took office on or
 * after the day it was installed: the mayor of the partial election ends it on every page, with
 * nothing to withdraw by hand. That mayor ends it for good, even after leaving office in turn: a
 * delegation installed later is a new published event.
 */
export async function getCommuneDelegationSpeciale(
  inseeCode: string
): Promise<DelegationSpecialeVue | null> {
  "use cache";
  cacheTag("territoires", "politicians", `territoire:${inseeCode}`);
  cacheLife("synced");

  const row = await db.territoireEvenement.findFirst({
    where: {
      type: "DELEGATION_SPECIALE",
      territoryType: "COM",
      territoryCode: inseeCode,
      status: "PUBLISHED",
    },
    orderBy: { occurredOn: "desc" },
    select: { occurredOn: true, payload: true, sourceLabel: true, sourceUrl: true },
  });
  if (!row) return null;

  const evenement = parseEvenementPayload("DELEGATION_SPECIALE", row.payload);
  if (evenement?.type !== "DELEGATION_SPECIALE") return null;

  const maireElu = await db.mandate.findFirst({
    where: {
      type: "MAIRE",
      startDate: { gte: row.occurredOn },
      localData: { communeId: inseeCode, sectorLabel: null },
    },
    select: { id: true },
  });
  if (maireElu) return null;

  return {
    depuis: row.occurredOn.toISOString().slice(0, 10),
    president: evenement.president,
    partielle: evenement.partielle,
    source: sourceDe(row),
  };
}
