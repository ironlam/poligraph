/** Speaking time recorded by the Arcom, as the pages read it. Dates are ISO strings (YYYY-MM-DD). */

export type SpeakingTimeSource = {
  title: string;
  url: string;
  /** Date data.gouv.fr gives for the file. */
  publishedAt: string;
};

export type SpeakingTimeShare = { key: string; seconds: number };

/** Block of a profile: the monthly files, out of campaign. */
export type ProfileSpeakingTime = {
  /** Label as published by the Arcom, so a reader can check the match. */
  label: string;
  /** Last months published, oldest first, a month without a figure counted as 0. */
  months: Array<{ month: string; seconds: number }>;
  latest: {
    month: string;
    seconds: number;
    /** Antennas of the latest month, longest first, at most SPEAKING_TIME_PROFILE_TOP_SERVICES. */
    services: SpeakingTimeShare[];
    otherServices: { count: number; seconds: number };
    /** JTF, MAG, PROG, in that order, those with a figure only. */
    programTypes: SpeakingTimeShare[];
  };
  source: SpeakingTimeSource;
};

export type CampaignCandidateTime = {
  /** Label as published. */
  label: string;
  /** Profile linked to the label, null when none: the row is then shown without a link. */
  politicianSlug: string | null;
  candidateSeconds: number;
  supportSeconds: number;
  antennaSeconds: number;
};

/** One period of a campaign: the latest cumulative file published for it. */
export type CampaignPhase = {
  periodStart: string;
  periodEnd: string;
  source: SpeakingTimeSource;
  /** Whether the file records airtime too (from the second period on). */
  hasAntenna: boolean;
  /** Alphabetical, by label. */
  candidates: CampaignCandidateTime[];
};

export type MonthlyCandidateTime = {
  label: string;
  politicianSlug: string;
  seconds: number;
};

export type PresidentialSpeakingTime = {
  /** Latest period first. Empty until the Arcom's campaign files reach data.gouv.fr. */
  phases: CampaignPhase[];
  /** Latest monthly file, restricted to the running candidates, while no campaign file exists. */
  monthly: { month: string; source: SpeakingTimeSource; candidates: MonthlyCandidateTime[] } | null;
};

/** One affiliation of the party view, as the Arcom writes it. */
export type PartySpeakingShare = {
  /** Affiliation as published, or null when a row carries none. */
  label: string | null;
  seconds: number;
  /** Part of the counted total, between 0 and 1. */
  share: number;
  /** Public party page matching the affiliation, null when none or ambiguous. */
  partySlug: string | null;
};

/**
 * Party view: the latest monthly files added up by affiliation. The executive is apart, the
 * President's remarks outside the political debate are counted in no share.
 */
export type PartySpeakingTime = {
  /** First and last month added up ("2025-01", "2025-12") and the number of monthly files. */
  firstMonth: string;
  lastMonth: string;
  monthCount: number;
  /** Seconds the shares are computed on: executive and affiliations, remarks outside excluded. */
  countedSeconds: number;
  /** Labels: the Arcom affiliations counted as the executive, as published. */
  executive: { seconds: number; share: number; labels: string[] };
  presidentOutsideDebateSeconds: number;
  /** Affiliations at SPEAKING_TIME_PARTY_MIN_SHARE or more, longest first. */
  listed: PartySpeakingShare[];
  /** The others, longest first, folded under « Autres ». */
  others: PartySpeakingShare[];
  /** Whether the months straddle the Arcom's change on night broadcasts (SPEAKING_TIME_NIGHT_RULE). */
  spansNightRule: boolean;
  /** The data.gouv.fr datasets the files come from, latest publication date of each. */
  sources: Array<{ title: string; url: string; publishedAt: string }>;
};
