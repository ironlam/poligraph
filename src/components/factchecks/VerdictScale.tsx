import Link from "next/link";
import { FACTCHECK_RATING_LABELS } from "@/config/labels";
import {
  SCALE_OUTSIDE,
  VERDICT_SCALE,
  scaleColor,
  scaleInk,
  scaleRuleLabel,
  scaleStepOf,
  type ScaleStep,
} from "@/config/factcheck-scale";
import { cn } from "@/lib/utils";
import type { FactCheckRating } from "@/types";

/**
 * The verdict scale drawn three ways: a pill with the outlet's exact rating, a five-step rule
 * (mini on a card, large on the fact-check page) and the step filter of the list.
 */

function tint(step: ScaleStep | null): string {
  return `color-mix(in oklab, ${scaleColor(step)} 10%, var(--card))`;
}

export function VerdictStamp({
  rating,
  size = "sm",
  className,
}: {
  rating: FactCheckRating;
  size?: "sm" | "lg";
  className?: string;
}) {
  const step = scaleStepOf(rating);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border font-bold",
        size === "lg"
          ? "px-4 py-1 font-display text-xl font-extrabold"
          : "px-2.5 py-0.5 text-[13px]",
        className
      )}
      style={{ borderColor: scaleColor(step), backgroundColor: tint(step), color: scaleInk(step) }}
    >
      {FACTCHECK_RATING_LABELS[rating]}
    </span>
  );
}

/** Five-step rule. The step of the rating is coloured, the others stay on --muted. */
export function ScaleRule({
  rating,
  size = "mini",
  className,
}: {
  rating: FactCheckRating;
  size?: "mini" | "large";
  className?: string;
}) {
  const step = scaleStepOf(rating);
  const large = size === "large";
  return (
    <div
      role="img"
      aria-label={scaleRuleLabel(rating)}
      className={cn("grid grid-cols-5", large ? "gap-1.5" : "w-24 gap-[3px]", className)}
    >
      {VERDICT_SCALE.map((s) => (
        <div key={s.step} className="flex flex-col gap-1.5">
          <span
            className={cn("rounded-full", large ? "h-2.5" : "h-[5px]")}
            style={{ backgroundColor: s.step === step ? scaleColor(s.step) : "var(--muted)" }}
          />
          {large && (
            <span
              aria-hidden="true"
              className={cn(
                "text-[13px]",
                s.step === step ? "font-bold text-foreground" : "text-muted-foreground"
              )}
            >
              {s.label}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

function Dot({ step }: { step: ScaleStep | null }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
      style={{ backgroundColor: scaleColor(step) }}
    />
  );
}

/**
 * Step filter of /factchecks. Each step is a link: a click filters, a click on the active step
 * clears it. Below `sm` the pills scroll sideways; from `sm` the five steps form one ruler with
 * Invérifiable set apart.
 */
export function ScaleFilter({
  counts,
  active,
  hrefFor,
}: {
  counts: Record<string, number>;
  active: string | undefined;
  /** URL with `verdict` set to the value, or cleared when the value is undefined. */
  hrefFor: (verdict: string | undefined) => string;
}) {
  const steps = [
    ...VERDICT_SCALE.map((s) => ({
      key: s.filterValue,
      step: s.step as ScaleStep | null,
      label: s.label,
      count: s.ratings.reduce((sum, r) => sum + (counts[r] ?? 0), 0),
    })),
    {
      key: SCALE_OUTSIDE.filterValue,
      step: null,
      label: SCALE_OUTSIDE.label,
      count: counts[SCALE_OUTSIDE.filterValue] ?? 0,
    },
  ];

  return (
    <nav aria-labelledby="fc-echelle" className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 sm:px-0">
        <h2 id="fc-echelle" className="font-display text-lg font-bold">
          L{"'"}échelle des verdicts
        </h2>
        <p className="text-sm text-muted-foreground">
          Mitigé regroupe partiellement vrai, trompeur et hors contexte.
        </p>
      </div>
      <ul className="relative flex gap-2 overflow-x-auto px-4 pb-1 sm:grid sm:grid-cols-[repeat(5,minmax(0,1fr))_minmax(0,1.1fr)] sm:gap-3 sm:overflow-visible sm:px-0 sm:pb-0">
        {steps.map((s) => {
          const isActive = active === s.key;
          const outside = s.step === null;
          return (
            <li key={s.key} className="shrink-0">
              <Link
                href={hrefFor(isActive ? undefined : s.key)}
                scroll={false}
                prefetch={false}
                aria-current={isActive ? "true" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border bg-card px-3.5 text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  "sm:flex sm:h-full sm:flex-col sm:items-start sm:gap-1.5 sm:rounded-xl sm:px-3 sm:py-3",
                  outside && "sm:border-dashed",
                  isActive && "border-foreground ring-1 ring-foreground"
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "hidden h-1.5 w-full rounded-full sm:block",
                    outside && "opacity-70"
                  )}
                  style={{ backgroundColor: scaleColor(s.step) }}
                />
                <span className="sm:hidden">
                  <Dot step={s.step} />
                </span>
                <span className="font-medium sm:font-bold">{s.label}</span>
                <span className="tabular-nums text-muted-foreground sm:text-xs">
                  {s.count.toLocaleString("fr-FR")}
                  <span className="hidden sm:inline">
                    {" "}
                    vérification{s.count > 1 ? "s" : ""}
                    {outside ? ", hors échelle" : ""}
                  </span>
                  <span className="sr-only sm:hidden"> vérifications</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export interface CorpusBreakdown {
  faux: number;
  trompeur: number;
  vrai: number;
  inverifiable: number;
}

/**
 * Corpus distribution on the navy banner. Colours are the scale steps that keep 3:1 on navy in
 * both themes (the banner stays navy in dark mode): Faux uses --scale-1-marine.
 */
/** The verdict groups as segments of a bar drawn on navy (corpus bar, a person's record). */
export function navyBreakdownParts(breakdown: CorpusBreakdown) {
  return [
    {
      key: "faux",
      label: "Faux, plutôt faux",
      value: breakdown.faux,
      color: "var(--scale-1-marine)",
    },
    { key: "trompeur", label: "Mitigé", value: breakdown.trompeur, color: "var(--scale-3)" },
    { key: "vrai", label: "Vrai, plutôt vrai", value: breakdown.vrai, color: "var(--scale-4)" },
    {
      key: "inverifiable",
      label: "Invérifiable",
      value: breakdown.inverifiable,
      color: "var(--scale-hors)",
    },
  ];
}

export function CorpusBar({ breakdown }: { breakdown: CorpusBreakdown }) {
  const total = breakdown.faux + breakdown.trompeur + breakdown.vrai + breakdown.inverifiable;
  if (total === 0) return null;
  const parts = navyBreakdownParts(breakdown);
  const fmt = (n: number) => n.toLocaleString("fr-FR");
  const ariaLabel = `Répartition des ${fmt(total)} vérifications : ${parts
    .map((p) => `${p.label.toLowerCase()} ${fmt(p.value)}`)
    .join(", ")}`;

  return (
    <div className="rounded-2xl border border-white/20 bg-white/5 px-4 py-3.5">
      <p className="text-[13px] font-bold text-white/85">Les verdicts du corpus</p>
      <div
        role="img"
        aria-label={ariaLabel}
        className="mt-2.5 flex h-3 gap-0.5 overflow-hidden rounded-full"
      >
        {parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <span key={p.key} style={{ flex: p.value, backgroundColor: p.color }} />
          ))}
      </div>
      <div className="mt-3 grid grid-cols-4 gap-3" aria-hidden="true">
        {parts.map((p) => (
          <div key={p.key}>
            <p className="font-display text-xl font-extrabold tabular-nums">{fmt(p.value)}</p>
            <p className="flex items-center gap-1.5 text-xs text-white/85">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: p.color }}
              />
              {p.label}
            </p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-white/85">
        Les rédactions vérifient surtout ce qui paraît douteux : cette répartition décrit leurs
        choix, pas la parole politique en général.
      </p>
    </div>
  );
}
