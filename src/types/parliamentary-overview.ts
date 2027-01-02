/**
 * Shapes of the parliamentary overview of a profile, read by `src/lib/data/parliamentary-overview.ts`
 * and rendered by `ParliamentaryOverview`.
 */
import type { VotePosition } from "@/generated/prisma";

export interface ChamberParticipationBenchmark {
  /** Rounded percentage, comparable to the individual rate. */
  average: number;
  scrutins: number;
}

export interface KeyTextVote {
  scrutinId: string;
  /** Path segment of the scrutin page: its slug, or its id for the few without one. */
  scrutinPath: string;
  title: string;
  votingDate: Date;
  /** Null when no vote of the person is recorded on this scrutin. */
  position: VotePosition | null;
  agreement: "SAME" | "DIFFERENT" | null;
}
