"use client";

import { useState } from "react";
import Link from "next/link";

export type SubtopicCandidateFilterItem = {
  slug: string;
  name: string;
  count: number;
  href: string;
};

/** Below this many candidates the whole list fits on a phone screen: a search field is noise. */
const CANDIDATE_SEARCH_THRESHOLD = 12;

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("fr");
}

/**
 * The candidate list of a subtopic, narrowed as the reader types.
 *
 * Every row is a link present in the server HTML, so the list works without JavaScript and the
 * field only hides rows. The links carry `nofollow`: subtopics x candidates is a multiplicative
 * space of noindex pages that crawlers have no reason to walk. The fetch itself is closed in
 * robots.txt (PRESIDENTIAL_SUBTOPIC_CANDIDATE_DISALLOW).
 */
export function SubtopicCandidateFilter({
  items,
  allHref,
  allCount,
  activeSlug,
}: {
  items: SubtopicCandidateFilterItem[];
  allHref: string;
  allCount: number;
  activeSlug: string | null;
}) {
  const [query, setQuery] = useState("");
  const needle = fold(query.trim());
  const visible = needle ? items.filter((item) => fold(item.name).includes(needle)) : items;
  const rowClass =
    "flex min-h-11 items-center justify-between gap-3 border-b border-border px-1 font-semibold text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-[current=true]:text-foreground";

  return (
    <div className="border-t border-border px-4 pb-2 pt-3">
      {items.length >= CANDIDATE_SEARCH_THRESHOLD && (
        <input
          id="subtopic-candidate-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Rechercher un candidat"
          aria-controls="subtopic-candidate-list"
          placeholder="Rechercher un candidat"
          autoComplete="off"
          className="mb-1 min-h-11 w-full rounded-lg border border-border bg-background px-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        />
      )}
      <ul id="subtopic-candidate-list">
        {!needle && (
          <li>
            <Link
              href={allHref}
              prefetch={false}
              aria-current={activeSlug === null ? "true" : undefined}
              className={rowClass}
            >
              Tous les candidats
              <span className="font-normal text-muted-foreground">{allCount}</span>
            </Link>
          </li>
        )}
        {visible.map((item) => (
          <li key={item.slug}>
            <Link
              href={item.href}
              prefetch={false}
              rel="nofollow"
              aria-current={activeSlug === item.slug ? "true" : undefined}
              className={rowClass}
            >
              {item.name}
              <span className="font-normal text-muted-foreground">{item.count}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p role="status" className="py-2 text-sm text-muted-foreground" hidden={visible.length > 0}>
        Aucun candidat ne correspond à cette recherche.
      </p>
    </div>
  );
}
