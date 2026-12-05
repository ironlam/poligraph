import Link from "next/link";
import { cn } from "@/lib/utils";
import type { StepState, TextProgressView } from "@/lib/votes/text-progress";

interface TextProgressRailProps {
  dossierHref: string;
  dossierTitle: string;
  /** « Proposition de loi de Hendrik Davi », or null when nothing reliable can be said. */
  dossierLine: string | null;
  view: TextProgressView;
}

const DOT: Record<StepState, string> = {
  done: "bg-primary text-primary-foreground",
  started: "border-2 border-primary bg-card text-primary",
  todo: "border-2 border-border bg-card text-muted-foreground",
  not_reached: "border-2 border-dashed border-border bg-card text-muted-foreground",
};

/**
 * The six steps of the procedure, this vote's step marked. Horizontal from `md`, vertical below.
 * The rail is one image for assistive technologies: its aria-label states every step in words,
 * so no information is carried by colour or position alone.
 */
export function TextProgressRail({
  dossierHref,
  dossierTitle,
  dossierLine,
  view,
}: TextProgressRailProps) {
  const last = view.steps.length - 1;
  return (
    <section aria-labelledby="sc-parcours" className="rounded-xl border bg-card p-4 sm:p-6">
      <div className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
        <h3 id="sc-parcours" className="font-display text-lg font-bold">
          <Link href={dossierHref} prefetch={false} className="text-link hover:underline">
            {dossierTitle}
          </Link>
        </h3>
        {dossierLine ? <p className="text-sm text-muted-foreground">{dossierLine}</p> : null}
      </div>

      <div role="img" aria-label={view.ariaLabel}>
        <ol className="flex flex-col md:flex-row">
          {view.steps.map((step, i) => (
            <li key={step.label} className="flex gap-3 md:flex-1 md:flex-col md:gap-2">
              {/* Dot and connector: a column on mobile, a row from md. */}
              <div className="flex flex-col items-center md:flex-row">
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-display text-sm font-extrabold",
                    DOT[step.state],
                    step.isVoteStep && "ring-4 ring-brand/35"
                  )}
                >
                  {i + 1}
                </span>
                {i < last ? (
                  <span
                    className={cn(
                      "my-1 w-[3px] flex-1 rounded-full md:mx-1 md:my-0 md:h-[3px] md:w-auto",
                      step.state === "done" && view.steps[i + 1]!.state !== "todo"
                        ? "bg-primary"
                        : "bg-border"
                    )}
                  />
                ) : null}
              </div>
              <div className="min-w-0 pb-4 md:pb-0 md:pr-3">
                <span
                  className={cn(
                    "block text-sm",
                    step.state === "done" || step.state === "started"
                      ? "font-bold text-foreground"
                      : "font-semibold text-muted-foreground"
                  )}
                >
                  {step.label}
                </span>
                {step.isVoteStep ? (
                  <span className="mt-1 inline-block rounded-full border border-brand-on-surface/40 px-2 py-0.5 text-xs font-bold text-brand-on-surface">
                    Ce vote
                  </span>
                ) : null}
                <span className="mt-1 block text-xs text-muted-foreground">{step.detail}</span>
              </div>
            </li>
          ))}
        </ol>
      </div>

      {view.votePlacement || view.textSituation ? (
        <p className="mt-4 border-t pt-4 text-sm leading-relaxed">
          {view.votePlacement ? <strong className="font-bold">{view.votePlacement}</strong> : null}
          {view.votePlacement && view.textSituation ? " " : null}
          {view.textSituation}
        </p>
      ) : null}
    </section>
  );
}
