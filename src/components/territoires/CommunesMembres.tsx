"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";

export interface CommuneMembreCarte {
  inseeCode: string;
  name: string;
  href: string;
  /** "12 345 hab.", or null when no figure is held. */
  population: string | null;
  /** Shown only when the body spans several departments. */
  departement: string | null;
}

/** From this many members the list gets a filter: a short list is read at a glance. */
export const FILTRE_A_PARTIR_DE = 16;

/** Case and accents ignored: « saint etienne » finds Saint-Étienne-de-Montluc. */
const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Member communes of an intercommunality, as cards in alphabetical order (no ranking, D17). The
 * whole list is in the server HTML; the filter only hides cards.
 */
export function CommunesMembres({ membres }: { membres: CommuneMembreCarte[] }) {
  const [query, setQuery] = useState("");
  const inputId = useId();
  const q = plain(query);
  const visibles = q ? membres.filter((m) => plain(m.name).includes(q)) : membres;

  return (
    <div>
      {membres.length >= FILTRE_A_PARTIR_DE && (
        <div className="relative mb-4 max-w-sm">
          <label htmlFor={inputId} className="sr-only">
            Chercher une commune de la liste
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id={inputId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Chercher une commune"
            className="h-11 pl-9"
            autoComplete="off"
          />
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {q
          ? `${visibles.length} commune${visibles.length > 1 ? "s" : ""} sur ${membres.length}`
          : ""}
      </p>
      {visibles.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucune commune de la liste ne porte ce nom.</p>
      ) : (
        // Two columns from the phone up: 130 communes stay a short scroll.
        <ul className="grid grid-cols-2 gap-2 lg:grid-cols-3">
          {visibles.map((m) => (
            <li key={m.inseeCode}>
              <Link
                href={m.href}
                prefetch={false}
                className="group flex h-full min-h-11 flex-col justify-center rounded-xl border bg-card px-3 py-2 transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none sm:px-4 sm:py-3"
              >
                <span className="break-words text-sm font-semibold leading-snug text-primary group-hover:underline sm:text-base">
                  {m.name}
                </span>
                {(m.population || m.departement) && (
                  <span className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                    {[m.departement && `(${m.departement})`, m.population]
                      .filter(Boolean)
                      .join(" ")}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
