import { PARTY_SEARCH_ALIASES } from "@/config/party-search-aliases";
import { normalizeNameQuery } from "./name-normalize";

/**
 * Forme comparable d'une requête de parti : celle des noms de personnes, plus une faute
 * fréquente des requêtes réelles (« partie socialiste » pour « parti socialiste »).
 */
export function normalizePartyQuery(raw: string): string {
  return normalizeNameQuery(raw)
    .split(" ")
    .map((word) => {
      if (word === "partie") return "parti";
      return word;
    })
    .join(" ");
}

const ALIAS_INDEX: ReadonlyMap<string, readonly string[]> = (() => {
  const index = new Map<string, string[]>();
  for (const [slug, aliases] of Object.entries(PARTY_SEARCH_ALIASES)) {
    for (const alias of aliases) {
      const key = normalizePartyQuery(alias);
      const slugs = index.get(key) ?? [];
      if (!slugs.includes(slug)) slugs.push(slug);
      index.set(key, slugs);
    }
  }
  return index;
})();

/** Slugs des partis dont un nom usuel est exactement la requête, après normalisation. */
export function partySlugsForAlias(raw: string): string[] {
  return [...(ALIAS_INDEX.get(normalizePartyQuery(raw)) ?? [])];
}
