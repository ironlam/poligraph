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
