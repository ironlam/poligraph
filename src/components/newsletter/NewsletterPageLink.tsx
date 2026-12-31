import { ExternalLink } from "lucide-react";
import {
  newsletterHref,
  type NewsletterPageLink as Link,
  type NewsletterPlacement,
} from "@/config/newsletter";

/**
 * One line, on the page of a subject, that leads to the newsletter article answering a question
 * the page raises. The article is chosen in `src/config/newsletter.ts`; nothing when none is set
 * or its date has passed.
 */
export function NewsletterPageLink({
  link,
  placement,
}: {
  link: Link | null;
  placement: NewsletterPlacement;
}) {
  if (!link) return null;
  return (
    <a
      href={newsletterHref(link.url, placement)}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-3 flex max-w-2xl items-center gap-3 rounded-xl border bg-card px-4 py-3 transition-colors hover:bg-accent/40"
      data-umami-event="newsletter_click"
      data-umami-event-placement={placement}
    >
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block text-xs text-muted-foreground">À lire dans la newsletter</span>
        <span className="text-sm font-bold">{link.title}</span>
        <span className="sr-only"> (Substack, nouvel onglet)</span>
      </span>
      <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </a>
  );
}
