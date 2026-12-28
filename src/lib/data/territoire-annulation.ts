import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { isEvenementSourceUrl, parseEvenementPayload } from "@/lib/territoires/evenements";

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
    source: {
      label: row.sourceLabel,
      url: isEvenementSourceUrl(row.sourceUrl) ? row.sourceUrl : null,
    },
  };
}
