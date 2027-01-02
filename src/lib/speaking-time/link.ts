import { speakingTimePersonKey } from "./parse";

export type SpeakingTimeLinkStatus = "AUTO" | "OVERRIDE" | "AMBIGUOUS" | "NONE";

export type LinkCandidate = { id: string; slug: string };

export type LinkDecision = { politicianId: string | null; status: SpeakingTimeLinkStatus };

/** Key of a profile, comparable to `speakingTimePersonKey` of an Arcom label ("NOM Prénom"). */
export function politicianSpeakingTimeKey(politician: {
  lastName: string;
  firstName: string;
}): string {
  return speakingTimePersonKey(`${politician.lastName} ${politician.firstName}`);
}

/**
 * Which profile an Arcom label is shown on. A reviewed override wins (a slug, or null to keep the
 * label off every profile). Otherwise the label is linked only when exactly one published profile
 * carries the same normalised name: two profiles with that name, or none, link nothing.
 *
 * Measured on 2027-01-01 against the 278 labels above ten minutes in December 2025: 232 names
 * match one profile, 6 match several, 40 match none.
 */
export function decideSpeakingTimeLink(
  personKey: string,
  candidates: readonly LinkCandidate[],
  overrides: Readonly<Record<string, string | null>>,
  profilesBySlug: ReadonlyMap<string, string>
): LinkDecision {
  if (Object.hasOwn(overrides, personKey)) {
    const slug = overrides[personKey];
    const id = slug ? profilesBySlug.get(slug) : undefined;
    return { politicianId: id ?? null, status: "OVERRIDE" };
  }
  if (candidates.length === 1) return { politicianId: candidates[0]!.id, status: "AUTO" };
  if (candidates.length > 1) return { politicianId: null, status: "AMBIGUOUS" };
  return { politicianId: null, status: "NONE" };
}
