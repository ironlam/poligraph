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
  // Linked from the footer of delphinebatho.fr, read on 2026-12-03.
  "delphine-batho": {
    did: "did:plc:6ibwetb65q2ptygwrnpxruem",
    handle: "delphinebatho.bsky.social",
  },
  // Linked from the home page of glucks2027.fr, read on 2026-12-03.
  "raphael-glucksmann": {
    did: "did:plc:tp4h6s2oey6byfx6d7d6qhhv",
    handle: "raphaelglucksmann.bsky.social",
  },
  // Linked from the footer of melenchon2027.fr, read on 2026-12-03.
  "jean-luc-melenchon": {
    did: "did:plc:jtdzdmfunl7lqytyoz3ve6pp",
    handle: "jlmelenchon.bsky.social",
  },
  // Linked from the footer of marinetondelier.fr, read on 2026-12-03.
  "marine-tondelier": {
    did: "did:plc:gixn227k63od3d4cyrwp67w5",
    handle: "marinetondelier.fr",
  },
};

/** The account admitted for this fiche, or null. */
export function compteBluesky(
  politicianSlug: string,
  registre: Readonly<Record<string, CompteBluesky>> = CANDIDATS_BLUESKY
): CompteBluesky | null {
  return Object.hasOwn(registre, politicianSlug) ? registre[politicianSlug]! : null;
}
