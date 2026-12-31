import Image from "next/image";
import { ExternalLink } from "lucide-react";
import {
  NEWSLETTER_ARCHIVE_URL,
  NEWSLETTER_STALE_AFTER_DAYS,
  newsletterHref,
} from "@/config/newsletter";
import type { NewsletterArticle } from "@/lib/data/newsletter";

const DAY_MS = 86_400_000;

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    timeZone: "Europe/Paris",
  });
}

/** Pure. True when the latest article is older than the stale threshold. */
export function isNewsletterStale(latest: NewsletterArticle, now: Date): boolean {
  return (
    now.getTime() - new Date(latest.publishedAt).getTime() > NEWSLETTER_STALE_AFTER_DAYS * DAY_MS
  );
}

function event(position: string) {
  return {
    "data-umami-event": "newsletter_click",
    "data-umami-event-placement": "accueil",
    "data-umami-event-position": position,
  };
}

const NEW_TAB = <span className="sr-only"> (Substack, nouvel onglet)</span>;

/**
 * Home block « À lire »: the latest articles of the newsletter, which open on Substack. The
 * latest article with its picture and the one before on a line; after a month without a new
 * article, a single line without picture, so the home page never looks abandoned. Nothing when
 * the feed gave nothing.
 */
export function NewsletterArticles({
  articles,
  now,
}: {
  articles: NewsletterArticle[];
  now: Date;
}) {
  const [latest, previous] = articles;
  if (!latest) return null;

  if (isNewsletterStale(latest, now)) {
    return (
      <section aria-labelledby="a-lire-titre">
        <h2 id="a-lire-titre" className="mb-4 text-lg font-display font-bold">
          À lire
        </h2>
        <a
          href={newsletterHref(latest.url, "accueil")}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm transition-colors hover:bg-accent/40"
          {...event("1")}
        >
          <span className="min-w-0 flex-1 leading-snug">
            <span className="block text-xs text-muted-foreground">
              Dernier article de la newsletter · {formatDay(latest.publishedAt)}
            </span>
            <span className="font-bold">{latest.title}</span>
            {NEW_TAB}
          </span>
          <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </a>
      </section>
    );
  }

  return (
    <section aria-labelledby="a-lire-titre">
      <div className="-mt-2 mb-2 flex items-center justify-between gap-3">
        <h2 id="a-lire-titre" className="text-lg font-display font-bold">
          À lire
        </h2>
        <a
          href={newsletterHref(NEWSLETTER_ARCHIVE_URL, "accueil")}
          target="_blank"
          rel="noopener noreferrer"
          className="group inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-link"
          {...event("archive")}
        >
          <span className="underline decoration-link/40 decoration-2 underline-offset-4 group-hover:decoration-link">
            Tous les articles
          </span>
          <span className="sr-only"> de la newsletter (Substack, nouvel onglet)</span>
          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </a>
      </div>

      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        <li>
          <a
            href={newsletterHref(latest.url, "accueil")}
            target="_blank"
            rel="noopener noreferrer"
            className="flex gap-3.5 px-4 py-3.5 transition-colors hover:bg-accent/40"
            {...event("1")}
          >
            {latest.imageUrl && (
              <Image
                src={latest.imageUrl}
                alt=""
                width={168}
                height={88}
                sizes="(min-width: 1024px) 168px, 120px"
                className="h-[63px] w-[120px] shrink-0 rounded-lg border object-cover lg:h-[88px] lg:w-[168px]"
              />
            )}
            <span className="flex min-w-0 flex-col gap-1">
              <span className="text-xs text-muted-foreground">
                Newsletter · {formatDay(latest.publishedAt)}
              </span>
              <span className="text-[15px] font-bold leading-snug lg:text-base">
                {latest.title}
                {NEW_TAB}
              </span>
              {latest.description && (
                <span className="hidden text-sm leading-snug text-muted-foreground lg:line-clamp-2">
                  {latest.description}
                </span>
              )}
            </span>
          </a>
        </li>
        {previous && (
          <li>
            <a
              href={newsletterHref(previous.url, "accueil")}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent/40"
              {...event("2")}
            >
              <span className="w-12 shrink-0 text-xs text-muted-foreground">
                {formatDay(previous.publishedAt)}
              </span>
              <span className="min-w-0 flex-1 text-sm leading-snug">
                {previous.title}
                {NEW_TAB}
              </span>
            </a>
          </li>
        )}
      </ul>
    </section>
  );
}
