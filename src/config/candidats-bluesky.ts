/**
 * Closed register of the Bluesky accounts whose latest posts a candidate's fiche may show
 * (Territoires v2, D31; AGENTS.md, editorial principle 4). Key: the slug of the candidate's fiche.
 *
 * An entry is added by a person, after opening the official campaign site and following its own
 * link to the account, never from a search or from memory. `did` is the permanent identifier of
 * the account and is what gets read: a handle can be released and taken over by someone else.
 * `handle` is only shown.
 */
export interface CompteBluesky {
  did: string;
  handle: string;
}

export const CANDIDATS_BLUESKY: Readonly<Record<string, CompteBluesky>> = {
  // Linked from the footer of melenchon2027.fr, read on 2026-12-03.
  "jean-luc-melenchon": {
    did: "did:plc:jtdzdmfunl7lqytyoz3ve6pp",
    handle: "jlmelenchon.bsky.social",
  },
};

/** The account admitted for this fiche, or null. */
export function compteBluesky(
  politicianSlug: string,
  registre: Readonly<Record<string, CompteBluesky>> = CANDIDATS_BLUESKY
): CompteBluesky | null {
  return Object.hasOwn(registre, politicianSlug) ? registre[politicianSlug]! : null;
}
