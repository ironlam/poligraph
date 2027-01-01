import { getPoliticianSpeakingTime } from "@/lib/data/speaking-time";
import { SpeakingTimeBlock } from "./SpeakingTimeBlock";

/**
 * Entry point of the block on a profile: reads its own data, so the page inserts it with one line
 * and the other profile blocks stay independent. Renders nothing when the Arcom does not record
 * the person, when the name is not linked unambiguously, or before the migration is applied.
 */
export async function SpeakingTimeSection({ politicianId }: { politicianId: string }) {
  const data = await getPoliticianSpeakingTime(politicianId);
  if (!data) return null;
  return <SpeakingTimeBlock data={data} />;
}
