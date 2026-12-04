import Link from "next/link";
import { cn, formatDate } from "@/lib/utils";
import { ScaleRule, VerdictStamp } from "@/components/factchecks/VerdictScale";
import type { FactCheckRating } from "@/types";

interface FactCheckCardProps {
  slug: string;
  claimText: string;
  claimant?: string | null;
  verdictRating: FactCheckRating;
  source: string;
  publishedAt: Date;
  mentions: Array<{
    isClaimant: boolean;
    politician: {
      slug: string;
      fullName: string;
    };
  }>;
  /** When filtering by politician, highlight their role (claimant vs mentioned) */
  highlightedSlug?: string;
}

const MAX_CITED = 3;

/** The hit area grows to 44 px without breaking the line: the name stays inline. */
const inlineTargetClass =
  "relative text-foreground hover:underline after:absolute after:inset-x-0 after:-inset-y-3 after:content-['']";

/**
 * A fact-check in the list: verdict pill and scale rule on one line, the claim as the link, then
 * who said it, the outlet and the date. The verdict belongs to the outlet, never to Poligraph.
 */
export function FactCheckCard({
  slug,
  claimText,
  claimant,
  verdictRating,
  source,
  publishedAt,
  mentions,
  highlightedSlug,
}: FactCheckCardProps) {
  const authors = mentions.filter((m) => m.isClaimant).map((m) => m.politician);
  // One author: the imported claimant label links to their page. Several: one link each, since a
  // combined label ("A et B") would link to the first person only.
  const author = authors.length === 1 ? authors[0]! : null;
  const authorName = authors.length > 1 ? null : claimant || author?.fullName || null;
  const hasAuthor = authors.length > 1 || authorName !== null;
  // People the fact-check names without them being its author: kept as links to their
  // fact-check pages, under a label that never reads as authorship.
  const cited = mentions.filter((m) => !m.isClaimant);
  const visibleCited = cited.slice(0, MAX_CITED);
  const hiddenCited = cited.length - visibleCited.length;
  const highlighted = highlightedSlug
    ? mentions.find((m) => m.politician.slug === highlightedSlug)
    : undefined;

  return (
    <article className="flex flex-col gap-2.5 rounded-2xl border bg-card p-4 transition-shadow hover:shadow-md">
      <div className="flex items-center justify-between gap-2">
        <VerdictStamp rating={verdictRating} />
        <ScaleRule rating={verdictRating} />
      </div>
      <h3 className="font-display text-[17px] font-bold leading-snug">
        <Link
          href={`/factchecks/${slug}`}
          prefetch={false}
          className="text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
        >
          &laquo;&nbsp;{claimText}&nbsp;&raquo;
        </Link>
      </h3>
      <p className="mt-auto py-2 text-sm leading-5">
        {highlighted && (
          <span className="mr-2 inline-flex rounded-full border px-2 text-xs font-medium">
            {highlighted.isClaimant ? "Propos direct" : "Mentionné"}
          </span>
        )}
        {authors.length > 1 &&
          authors.map((a, i) => (
            <span key={a.slug}>
              {i > 0 && ", "}
              <Link
                href={`/factchecks/politique/${a.slug}`}
                prefetch={false}
                className={cn(inlineTargetClass, "font-bold")}
              >
                {a.fullName}
              </Link>
            </span>
          ))}
        {authorName &&
          (author ? (
            <Link
              href={`/factchecks/politique/${author.slug}`}
              prefetch={false}
              className={cn(inlineTargetClass, "font-bold")}
            >
              {authorName}
            </Link>
          ) : (
            <strong>{authorName}</strong>
          ))}
        <span className="text-muted-foreground">
          {hasAuthor ? "\u00a0· " : ""}
          {source}, {formatDate(publishedAt)}
        </span>
      </p>
      {cited.length > 0 && (
        <p className="py-2 text-sm leading-5 text-muted-foreground">
          {cited.length > 1 ? "Personnes mentionnées" : "Personne mentionnée"} :{" "}
          {visibleCited.map((m, i) => (
            <span key={m.politician.slug}>
              {i > 0 && ", "}
              <Link
                href={`/factchecks/politique/${m.politician.slug}`}
                prefetch={false}
                className={inlineTargetClass}
              >
                {m.politician.fullName}
              </Link>
            </span>
          ))}
          {hiddenCited > 0 && ` et ${hiddenCited} autre${hiddenCited > 1 ? "s" : ""}`}
        </p>
      )}
    </article>
  );
}
