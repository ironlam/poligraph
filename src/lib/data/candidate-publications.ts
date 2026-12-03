import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { compteBluesky, type CompteBluesky } from "@/config/candidats-bluesky";
import { lireFilBluesky } from "@/lib/api/bluesky";

/**
 * Reader of the latest Bluesky posts shown on a candidate's fiche (Territoires v2, D31). The posts
 * are the candidate's own words, never a source: they are read from the public interface of the
 * network, shown, and stored nowhere. Nothing here may feed a fil, a counter, search, the API or a
 * prompt (AGENTS.md, editorial principle 4).
 */

export interface Publication {
  /** Record key of the post, unique within the account. */
  id: string;
  texte: string;
  /** ISO instant at which the network indexed the post. */
  date: string;
  url: string;
  /** What the post carries besides its text, which the fiche does not show. */
  media: "IMAGE" | "VIDEO" | null;
}

export interface PublicationsCandidat {
  handle: string;
  profilUrl: string;
  publications: Publication[];
}

/** Posts shown, the same number for every candidate. */
export const PUBLICATIONS_AFFICHEES = 3;
/** Posts read to find them: reposts and posts without text are skipped. */
const PUBLICATIONS_LUES = 30;

const itemSchema = z.object({
  post: z.object({
    uri: z.string(),
    indexedAt: z.iso.datetime({ offset: true }),
    author: z.object({ did: z.string() }),
    record: z.object({ text: z.string().max(3000), reply: z.unknown().optional() }),
    embed: z.object({ $type: z.string() }).optional(),
  }),
  reason: z.unknown().optional(),
});

function mediaDe(type: string | undefined): Publication["media"] {
  if (!type) return null;
  if (type.includes("video")) return "VIDEO";
  return type.includes("images") || type.includes("gallery") ? "IMAGE" : null;
}

/**
 * Pure. The latest posts the account wrote itself, in the order of the network: a repost, a reply
 * and a post without text are left out, and so is anything that is not a post of this account.
 */
export function publicationsDuFil(feed: unknown[], did: string): Publication[] {
  const publications: Publication[] = [];
  for (const brut of feed) {
    const item = itemSchema.safeParse(brut);
    if (!item.success || item.data.reason !== undefined) continue;
    const { post } = item.data;
    const cle = /^at:\/\/([^/]+)\/app\.bsky\.feed\.post\/([a-z0-9]+)$/.exec(post.uri);
    if (!cle || cle[1] !== did || post.author.did !== did) continue;
    const texte = post.record.text.trim();
    if (!texte || post.record.reply !== undefined) continue;
    publications.push({
      id: cle[2]!,
      texte,
      date: post.indexedAt,
      url: `https://bsky.app/profile/${did}/post/${cle[2]}`,
      media: mediaDe(post.embed?.$type),
    });
    if (publications.length === PUBLICATIONS_AFFICHEES) break;
  }
  return publications;
}

/**
 * The block of one candidate, or null: no registered account, no post with text, or the network
 * did not answer. A failure is caught here, outside the cached reader, so it is never kept.
 */
export async function getPublicationsCandidat(
  politicianSlug: string
): Promise<PublicationsCandidat | null> {
  const compte = compteBluesky(politicianSlug);
  if (!compte) return null;
  try {
    const publications = await loadPublications(compte.did);
    if (publications.length === 0) return null;
    return {
      handle: compte.handle,
      profilUrl: `https://bsky.app/profile/${compte.did}`,
      publications,
    };
  } catch (error) {
    console.warn("[candidate-publications] lecture impossible", politicianSlug, String(error));
    return null;
  }
}

/** One request for an account of the closed register. Throws on any failure. */
async function loadPublications(did: CompteBluesky["did"]): Promise<Publication[]> {
  "use cache";
  cacheLife("synced");
  cacheTag(`publications-candidat:${did}`);

  return publicationsDuFil(await lireFilBluesky(did, PUBLICATIONS_LUES), did);
}
