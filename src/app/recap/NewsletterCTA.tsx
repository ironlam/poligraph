import { ExternalLink, Mail } from "lucide-react";
import { SUBSTACK_URL } from "@/config/donation";

const FOCUS_CLASS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/** Substack subscribe link, tagged so Substack can tell readers coming from the recap page. */
export function substackRecapUrl(base: string): string {
  const url = new URL(base);
  url.searchParams.set("utm_source", "poligraph");
  url.searchParams.set("utm_medium", "site");
  url.searchParams.set("utm_campaign", "recap");
  return url.toString();
}

/**
 * Invitation to the Poligraph newsletter on Substack, shown under the weekly recap.
 *
 * A plain link rather than an embedded form: nothing loads from Substack until the reader clicks,
 * so the page keeps its weight, its CSP and its privacy promise. The personalised weekly email
 * (deputy votes, boussole profile) is subscribed to from the boussole, not from here.
 */
export function NewsletterCTA() {
  if (!SUBSTACK_URL) return null;

  return (
    <aside
      aria-labelledby="newsletter-cta-title"
      className="rounded-xl border bg-primary/5 p-6 print:hidden"
    >
      <h2 id="newsletter-cta-title" className="mb-2 flex items-center gap-2 font-semibold">
        <Mail aria-hidden="true" className="size-5 shrink-0 text-primary" />
        La newsletter Poligraph
      </h2>
      <p className="mb-4 max-w-[72ch] text-sm text-muted-foreground">
        Un article toutes les deux semaines pour lire les données au-delà des fiches : comment on
        vérifie une information, et ce que disent les chiffres. Gratuit, sur Substack.
      </p>
      <a
        href={substackRecapUrl(SUBSTACK_URL)}
        target="_blank"
        rel="noopener noreferrer"
        data-umami-event="newsletter_cta_click"
        data-umami-event-source="RECAP_PAGE"
        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-primary px-4 text-sm font-bold text-primary-foreground hover:bg-primary/90 ${FOCUS_CLASS}`}
      >
        S&apos;abonner sur Substack
        <ExternalLink aria-hidden="true" className="size-4" />
        <span className="sr-only"> (ouvre un nouvel onglet)</span>
      </a>
    </aside>
  );
}
