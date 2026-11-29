"use client";

import { useCallback, useReducer, useState } from "react";
import { nameQueryTokens, normalizeNameQuery } from "@/lib/search/name-normalize";
import type {
  CompareCategory,
  CompareGroupEntry,
  ComparePartyEntry,
  ComparePoliticianEntry,
  CompareSearchIndex,
} from "@/types/compare";

/**
 * Index du sélecteur de la page Comparer, chargé à la demande et une catégorie à la fois.
 *
 * Rien n'est téléchargé tant que la personne ne touche pas au champ : une URL de comparaison
 * partagée (les deux noms déjà choisis) n'en a pas besoin. Au premier focus, seule la catégorie
 * affichée arrive (573 députés au plus, quelques dizaines de Ko), depuis une entrée CDN partagée.
 * La recherche se fait ensuite dans le navigateur, sans requête par frappe.
 */

export type CompareSearchEntry =
  | { kind: "politician"; entry: ComparePoliticianEntry }
  | { kind: "party"; entry: ComparePartyEntry }
  | { kind: "group"; entry: CompareGroupEntry };

interface IndexedEntry {
  item: CompareSearchEntry;
  /** Identifiant passé dans l'URL (slug, ou id pour un groupe). */
  key: string;
  /** Tous les libellés cherchables, normalisés comme le moteur serveur. */
  haystack: string;
}

const MAX_RESULTS = 8;

// Cache de module, partagé par les deux sélecteurs et conservé d'une catégorie à l'autre.
const cache = new Map<CompareCategory, IndexedEntry[]>();
const pending = new Map<CompareCategory, Promise<IndexedEntry[] | null>>();

function toIndexed(data: CompareSearchIndex): IndexedEntry[] {
  const haystack = (...parts: (string | null)[]) =>
    normalizeNameQuery(parts.filter(Boolean).join(" "));

  if ("politicians" in data) {
    return data.politicians.map((entry) => ({
      item: { kind: "politician", entry },
      key: entry.slug,
      haystack: haystack(entry.fullName),
    }));
  }
  if ("parties" in data) {
    return data.parties.map((entry) => ({
      item: { kind: "party", entry },
      key: entry.slug,
      haystack: haystack(entry.name, entry.shortName),
    }));
  }
  return data.groups.map((entry) => ({
    item: { kind: "group", entry },
    key: entry.id,
    haystack: haystack(entry.name, entry.shortName, entry.code),
  }));
}

function loadIndex(category: CompareCategory): Promise<IndexedEntry[] | null> {
  const cached = cache.get(category);
  if (cached) return Promise.resolve(cached);
  const inFlight = pending.get(category);
  if (inFlight) return inFlight;

  const request = fetch(`/api/compare/search-index?cat=${category}`)
    .then((res) => {
      if (!res.ok) throw new Error(`index ${res.status}`);
      return res.json() as Promise<CompareSearchIndex>;
    })
    .then((data) => {
      const indexed = toIndexed(data);
      cache.set(category, indexed);
      return indexed;
    })
    .catch(() => null) // un prochain focus réessaiera
    .finally(() => pending.delete(category));

  pending.set(category, request);
  return request;
}

/**
 * Chaque mot tapé doit figurer dans le libellé, dans n'importe quel ordre : « luc jean » trouve
 * « Jean-Luc », « melenchon » trouve « Mélenchon ». L'ordre du serveur (notoriété, taille du
 * parti) est conservé.
 */
export function searchIndexed(
  entries: readonly IndexedEntry[],
  query: string,
  excludeKey?: string
): CompareSearchEntry[] {
  const tokens = nameQueryTokens(normalizeNameQuery(query));
  if (tokens.join("").length < 2) return [];

  const results: CompareSearchEntry[] = [];
  for (const e of entries) {
    if (e.key === excludeKey) continue;
    if (tokens.every((t) => e.haystack.includes(t))) {
      results.push(e.item);
      if (results.length === MAX_RESULTS) break;
    }
  }
  return results;
}

/** Pour les tests : repartir d'un état vierge. */
export function resetCompareSearchIndexForTests(): void {
  cache.clear();
  pending.clear();
}

export function useSearchIndex(category: CompareCategory) {
  // L'état vit dans le cache de module ; ce compteur ne sert qu'à redessiner à l'arrivée.
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [failedCategory, setFailedCategory] = useState<CompareCategory | null>(null);

  /** À appeler au focus du champ : télécharge l'index de la catégorie s'il manque. */
  const ensureLoaded = useCallback(() => {
    // Déjà chargé (par l'autre sélecteur, par exemple) : `isReady` le lit au prochain rendu.
    if (cache.has(category)) return;
    setFailedCategory(null);
    loadIndex(category).then((indexed) => {
      if (indexed === null) setFailedCategory(category);
      rerender();
    });
  }, [category]);

  const search = useCallback(
    (query: string, excludeKey?: string): CompareSearchEntry[] => {
      const indexed = cache.get(category);
      if (!indexed) return [];
      return searchIndexed(indexed, query, excludeKey);
    },
    [category]
  );

  return {
    isReady: cache.has(category),
    hasFailed: failedCategory === category,
    ensureLoaded,
    search,
  };
}
