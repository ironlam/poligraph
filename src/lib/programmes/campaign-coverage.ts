import type { CandidacyStatus } from "@/generated/prisma";

export type CoverageState = "programme" | "mesures" | "en_cours" | "aucun";

export type CoverageCandidacy = {
  status: CandidacyStatus;
  politicianSlug: string;
  partySlug?: string | null;
  partyName?: string | null;
  partyLabel: string | null;
  measureCount: number;
  /** `non_depouille`: a programme exists but our extraction is pending; never report it as absent. */
  programmeAbsence?: "aucun_programme" | "non_depouille" | null;
};

export type CoveragePlatform = {
  party: { slug: string | null } | null;
  election: { title: string };
};

export type CoverageItem = {
  key: string;
  partyName: string;
  state: CoverageState;
  /** Where the reader goes next: the party programme, or the candidate's measures. */
  href: string | null;
  detail: string;
};

export type CampaignCoverage = {
  items: CoverageItem[];
  counts: Record<CoverageState, number>;
};

const CANDIDATE_PATH = "/elections/presidentielle-2027/candidats";

function describeMeasures(count: number): string {
  if (count === 1) return "1 mesure de la candidature";
  return `${count.toLocaleString("fr-FR")} mesures de la candidature`;
}

function toItem(
  candidacy: CoverageCandidacy,
  partyName: string,
  key: string,
  platformElection: string | undefined
): CoverageItem {
  if (candidacy.partySlug && platformElection) {
    return {
      key,
      partyName,
      state: "programme",
      href: `/partis/${candidacy.partySlug}/programme`,
      detail: platformElection,
    };
  }
  if (candidacy.measureCount > 0) {
    return {
      key,
      partyName,
      state: "mesures",
      href: `${CANDIDATE_PATH}/${candidacy.politicianSlug}`,
      detail: describeMeasures(candidacy.measureCount),
    };
  }
  const candidatePath = `${CANDIDATE_PATH}/${candidacy.politicianSlug}`;
  if (candidacy.programmeAbsence === "non_depouille") {
    return {
      key,
      partyName,
      state: "en_cours",
      href: candidatePath,
      detail: "Programme repéré, traitement en cours",
    };
  }
  // Only the data may say a programme does not exist; otherwise the gap is ours.
  let detail = "Programme non trouvé ou pas encore traité";
  if (candidacy.programmeAbsence === "aucun_programme") detail = "Aucun programme publié";
  return { key, partyName, state: "aucun", href: null, detail };
}

/**
 * What Poligraph documents for each party carrying a declared 2027 candidacy. Every such party is
 * listed, including the ones with nothing documented: saying so is part of the information.
 * Candidacies with no party are left out (they have no party programme by definition).
 * One line per party, alphabetical; a party with several candidacies keeps the best documented.
 */
export function buildCampaignCoverage(
  candidacies: CoverageCandidacy[],
  platforms: CoveragePlatform[]
): CampaignCoverage {
  const platformElectionBySlug = new Map<string, string>();
  for (const platform of platforms) {
    if (platform.party?.slug)
      platformElectionBySlug.set(platform.party.slug, platform.election.title);
  }

  const rank: Record<CoverageState, number> = { programme: 3, mesures: 2, en_cours: 1, aucun: 0 };
  const byParty = new Map<string, CoverageItem>();

  for (const candidacy of candidacies) {
    if (candidacy.status !== "DECLARE") continue;
    const partyName = candidacy.partyName ?? candidacy.partyLabel;
    if (!partyName) continue;

    const key = candidacy.partySlug ?? partyName.toLocaleLowerCase("fr");
    const platformElection = platformElectionBySlug.get(candidacy.partySlug ?? "");
    const item = toItem(candidacy, partyName, key, platformElection);
    const current = byParty.get(key);
    if (!current || rank[item.state] > rank[current.state]) byParty.set(key, item);
  }

  const items = [...byParty.values()].sort((a, b) => a.partyName.localeCompare(b.partyName, "fr"));
  const counts: Record<CoverageState, number> = { programme: 0, mesures: 0, en_cours: 0, aucun: 0 };
  for (const item of items) counts[item.state] += 1;

  return { items, counts };
}
