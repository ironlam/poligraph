/**
 * Shapes returned by `src/services/vote-stats.ts`, declared here so that a component can type its
 * props without importing the service, which reads the database.
 */
import type { Chamber } from "@/generated/prisma";

/** Whether a participation rate may be published, and why not when it may not. */
export type ParticipationStatus = "AVAILABLE" | "SOURCE_INSUFFICIENT" | "COMPUTATION_INCOMPLETE";

export interface PartyVoteStats {
  partyId: string;
  partyName: string;
  partyShortName: string;
  partyColor: string | null;
  partySlug: string | null;
  totalVotes: number;
  pour: number;
  contre: number;
  abstention: number;
  nonVotant: number;
  absentVoteRows: number;
  cohesionRate: number;
  participationRate: number | null;
  participationStatus: ParticipationStatus;
}

export interface DivisiveScrutin {
  id: string;
  slug: string | null;
  title: string;
  votingDate: Date;
  chamber: Chamber;
  votesFor: number;
  votesAgainst: number;
  votesAbstain: number;
  divisionScore: number;
}

export interface VoteStatsResult {
  global: {
    totalScrutins: number;
    totalVotesFor: number;
    totalVotesAgainst: number;
    totalVotesAbstain: number;
    participationRate: number | null;
    participationStatus: ParticipationStatus;
    anScrutins: number;
    senatScrutins: number;
    adoptes: number;
    rejetes: number;
  };
  parties: PartyVoteStats[];
  divisiveScrutins: DivisiveScrutin[];
}

export interface PoliticianVotingStats {
  total: number;
  pour: number;
  contre: number;
  abstention: number;
  nonVotant: number;
  eligibleScrutins: number | null;
  scrutinsSansVoteEnregistre: number | null;
  participationRate: number | null;
  participationStatus: ParticipationStatus;
}

export interface ParticipationRankingEntry {
  politicianId: string;
  firstName: string;
  lastName: string;
  slug: string;
  photoUrl: string | null;
  partyId: string | null;
  partyShortName: string | null;
  partyColor: string | null;
  partySlug: string | null;
  groupCode: string | null;
  groupName: string | null;
  groupColor: string | null;
  mandateType: string;
  votesCount: number;
  eligibleScrutins: number;
  participationRate: number;
  dissidenceRate: number | null;
}

export interface ParticipationRankingResult {
  entries: ParticipationRankingEntry[];
  total: number;
}

export interface PartyParticipationStats {
  partyId: string;
  partyName: string;
  partyShortName: string;
  partyColor: string | null;
  partySlug: string | null;
  avgParticipationRate: number;
  memberCount: number;
}

export interface GroupParticipationStats {
  groupId: string;
  groupName: string;
  groupCode: string;
  groupColor: string | null;
  groupChamber: string;
  avgParticipationRate: number;
  memberCount: number;
}

export interface LegislativeKpi {
  scrutinsAnalyses: number;
  dossiersEnDiscussion: number;
  textesAdoptes: number;
}

export interface ThemeDistribution {
  theme: string;
  label: string;
  icon: string;
  count: number;
}

export interface PipelineRow {
  theme: string;
  label: string;
  icon: string;
  depose: number;
  enCommission: number;
  enCours: number;
  adopte: number;
  rejete: number;
  total: number;
}

export interface KeyVote {
  id: string;
  slug: string | null;
  title: string;
  votingDate: string;
  theme: string | null;
  themeLabel: string | null;
  themeIcon: string | null;
  votesFor: number;
  votesAgainst: number;
  votesAbstain: number;
  result: string;
  contestationScore: number;
}

export interface LegislativeStatsResult {
  kpi: LegislativeKpi;
  themesAN: ThemeDistribution[];
  themesSENAT: ThemeDistribution[];
  pipeline: PipelineRow[];
  keyVotesAN: KeyVote[];
  keyVotesSENAT: KeyVote[];
}

export interface PoliticianParliamentaryCardData {
  chamber: "AN" | "SENAT";
  mandateType: "DEPUTE" | "SENATEUR";
  votesCount: number;
  eligibleScrutins: number | null;
  participationRate: number | null;
  participationStatus: ParticipationStatus;
  rank: number | null;
  totalPeers: number | null;
  dissidenceRate: number | null;
  dissidenceCount: number | null;
  dissidenceTotal: number | null;
}

export interface PoliticianThemeDistribution {
  theme: string;
  label: string;
  icon: string;
  pour: number;
  contre: number;
  abstention: number;
  total: number;
}

export interface GroupDissidenceStats {
  groupId: string;
  groupCode: string;
  groupName: string;
  groupColor: string | null;
  groupChamber: string;
  avgDissidenceRate: number;
  memberCount: number;
}

export interface GroupDynamicsStats {
  groupId: string;
  groupCode: string;
  groupName: string;
  groupColor: string | null;
  groupSlug: string | null;
  chamber: string;
  cohesionPct: number;
  governmentAlignmentPct: number;
  averageParticipationPct: number | null;
}
