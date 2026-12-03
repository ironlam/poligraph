import Link from "next/link";
import { ExternalLink, HeartHandshake } from "lucide-react";
import {
  SUBSTACK_URL,
  supportAppealTipeeeUrl,
  type SupportAppealPlacement,
} from "@/config/donation";
import { SupportAppealViewTracker } from "./SupportAppealViewTracker";

const FOCUS_CLASS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const PRIMARY_CLASS = `inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-primary px-4 font-display text-sm font-bold text-primary-foreground hover:bg-primary/90 ${FOCUS_CLASS}`;
const SECONDARY_CLASS = `inline-flex min-h-11 items-center gap-2 text-sm font-bold text-primary underline hover:no-underline ${FOCUS_CLASS}`;

type Target = "tipeee" | "substack" | "soutenir";

/**
 * In-page support appeal for the presidential hub: Tipeee, the Substack letter once it exists,
 * and the full support page.
 *
 * Deliberately quiet. It sits in the flow at the end of the content, never over it, and is fully
 * rendered on the server: no pop-up, no layout shift, nothing to dismiss. The wording is the same
 * on every page and names no candidate, so the ask can never read as tied to one of them.
 */
export function SupportAppeal({ placement }: { placement: SupportAppealPlacement }) {
  const tipeeeUrl = supportAppealTipeeeUrl();
  const headingId = `soutenir-${placement}`;
  const event = (target: Target) => ({
    "data-umami-event": "support_appeal_click",
    "data-umami-event-placement": placement,
    "data-umami-event-target": target,
  });

  return (
    <SupportAppealViewTracker placement={placement}>
      <aside
        aria-labelledby={headingId}
        className="rounded-xl border border-border bg-card p-5 print:hidden md:p-6"
      >
        <h2
          id={headingId}
          className="flex items-center gap-2 font-display text-lg font-extrabold tracking-tight"
        >
          <HeartHandshake aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
          Poligraph est gratuit et sans publicité
        </h2>
        <p className="mt-2 max-w-[72ch] text-sm leading-relaxed text-muted-foreground-strong">
          Un projet citoyen indépendant, qui applique les mêmes critères à toutes les candidatures.
          Votre soutien finance l&apos;hébergement et la mise à jour des données.
        </p>
        <div className="mt-4 flex flex-col gap-x-5 gap-y-1 sm:flex-row sm:flex-wrap sm:items-center">
          {tipeeeUrl && (
            <a
              href={tipeeeUrl}
              target="_blank"
              rel="noopener noreferrer"
              {...event("tipeee")}
              className={PRIMARY_CLASS}
            >
              Soutenir sur Tipeee
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
              <span className="sr-only"> (ouvre un nouvel onglet)</span>
            </a>
          )}
          {SUBSTACK_URL && (
            <a
              href={SUBSTACK_URL}
              target="_blank"
              rel="noopener noreferrer"
              {...event("substack")}
              className={SECONDARY_CLASS}
            >
              Recevoir la lettre Poligraph
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
              <span className="sr-only"> (ouvre un nouvel onglet)</span>
            </a>
          )}
          <Link
            href="/soutenir"
            prefetch={false}
            {...event("soutenir")}
            className={SECONDARY_CLASS}
          >
            Toutes les façons de soutenir
          </Link>
        </div>
      </aside>
    </SupportAppealViewTracker>
  );
}
