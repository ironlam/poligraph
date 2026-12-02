"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown, ExternalLink } from "lucide-react";
import type { AxisComparison, AxisComparisonRow } from "@/lib/programmes/axis-comparison";
import { POSITION_MAX } from "@/lib/programmes/matching";
import { cn } from "@/lib/utils";

const TICKS = Array.from({ length: 2 * POSITION_MAX + 1 }, (_, index) => index);

function Scale({ value, color }: { value: number | null; color: string | null }) {
  return (
    <div
      aria-hidden="true"
      className="relative h-2.5 rounded-full border border-border/60 bg-muted"
    >
      {TICKS.map((tick) => (
        <span
          key={tick}
          className={cn(
            "absolute top-0 h-full -translate-x-px",
            tick === POSITION_MAX && "w-0.5 bg-muted-foreground/50",
            tick !== POSITION_MAX && "w-px bg-border"
          )}
          style={{ left: `${(tick / (2 * POSITION_MAX)) * 100}%` }}
        />
      ))}
      {value !== null && (
        // The ring keeps light party colours visible on the light track (non-text contrast).
        <span
          className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-foreground/70"
          style={{
            left: `${((value + POSITION_MAX) / (2 * POSITION_MAX)) * 100}%`,
            backgroundColor: color ?? "currentColor",
          }}
        />
      )}
    </div>
  );
}

function PartyRow({ row }: { row: AxisComparisonRow }) {
  if (row.position === null) {
    return (
      <li className="grid grid-cols-[4.5rem_1fr] items-center gap-3 py-2.5">
        <span className="truncate text-sm font-semibold" title={row.partyName}>
          {row.label}
        </span>
        <span className="text-sm text-muted-foreground">
          <span className="sr-only">{row.partyName} : </span>
          Non documenté avec une source
        </span>
      </li>
    );
  }

  const { position } = row;
  return (
    <li>
      <details className="group">
        <summary className="grid min-h-11 cursor-pointer list-none grid-cols-[4.5rem_1fr_1.25rem] items-center gap-3 rounded-lg py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span className="truncate text-sm font-semibold" title={row.partyName}>
            {row.label}
          </span>
          <Scale value={position.value} color={row.color} />
          <ChevronDown
            aria-hidden="true"
            className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
          />
          <span className="sr-only">
            {row.partyName} : {position.description}. Afficher l’extrait et la source.
          </span>
        </summary>
        <div className="mb-3 ml-[5.25rem] space-y-2 border-l-2 border-border pl-3 text-sm">
          <p className="font-medium">{position.description}</p>
          <p className="text-muted-foreground">{position.summary}</p>
          {position.sourceExcerpt && (
            <blockquote className="border-l-2 border-primary/40 pl-3 italic">
              « {position.sourceExcerpt} »
            </blockquote>
          )}
          <a
            href={position.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-primary underline underline-offset-4 hover:no-underline"
          >
            Source : {row.partyName}, {row.electionTitle}
            <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
            <span className="sr-only">(nouvel onglet)</span>
          </a>
        </div>
      </details>
    </li>
  );
}

/**
 * One axis at a time: on a phone, eight scales stacked would bury the comparison. All panels are
 * rendered (hidden ones too), so the content stays in the HTML. Tabs follow the WAI-ARIA tabs
 * pattern with manual activation keys: arrows move and select, Home and End jump.
 */
export function PartyAxisComparison({ comparisons }: { comparisons: AxisComparison[] }) {
  const baseId = useId();
  const [selected, setSelected] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function select(index: number) {
    setSelected(index);
    const tab = tabRefs.current[index];
    tab?.focus();
    tab?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const count = comparisons.length;
    const moves: Record<string, number> = {
      ArrowRight: (selected + 1) % count,
      ArrowLeft: (selected - 1 + count) % count,
      Home: 0,
      End: count - 1,
    };
    const target = moves[event.key];
    if (target === undefined) return;
    event.preventDefault();
    select(target);
  }

  return (
    <div className="space-y-3">
      <div
        role="tablist"
        aria-label="Axes thématiques"
        className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
      >
        {comparisons.map((comparison, index) => {
          const active = index === selected;
          // Roving tabindex: only the selected tab is in the Tab sequence.
          let tabIndex = -1;
          if (active) tabIndex = 0;
          return (
            <button
              key={comparison.axis}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              id={`${baseId}-tab-${index}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`${baseId}-panel-${index}`}
              tabIndex={tabIndex}
              onClick={() => select(index)}
              onKeyDown={onKeyDown}
              className={cn(
                "min-h-11 shrink-0 snap-start rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none",
                active && "border-primary bg-primary text-primary-foreground",
                !active && "border-border bg-card hover:bg-muted"
              )}
            >
              {comparison.shortLabel}
            </button>
          );
        })}
      </div>

      {comparisons.map((comparison, index) => (
        <div
          key={comparison.axis}
          id={`${baseId}-panel-${index}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${index}`}
          hidden={index !== selected}
          tabIndex={0}
          className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <h3 className="sr-only">{comparison.label}</h3>
          <p className="ml-[5.25rem] mr-8 flex justify-between gap-4 text-xs leading-snug text-muted-foreground">
            <span className="max-w-[48%]">← {comparison.poleA}</span>
            <span className="max-w-[48%] text-right">{comparison.poleB} →</span>
          </p>
          <ul className="divide-y divide-border/60">
            {comparison.rows.map((row) => (
              <PartyRow key={row.partySlug} row={row} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
