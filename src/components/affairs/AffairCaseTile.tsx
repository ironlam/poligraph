import Link from "next/link";
import { ChevronRight, FolderOpen } from "lucide-react";

/**
 * A dossier commun as a link, without attributing a judicial status by association: no face and
 * no status, only the title and the number of fiches.
 */
export function AffairCaseTile({
  slug,
  title,
  publicFicheCount,
}: {
  slug: string;
  title: string;
  publicFicheCount: number;
}) {
  return (
    <Link
      href={`/affaires/dossiers/${slug}`}
      prefetch={false}
      className="group flex h-full min-h-11 items-start gap-3 rounded-2xl border bg-card p-3.5 transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
    >
      <span
        aria-hidden="true"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-teinte text-primary"
      >
        <FolderOpen className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[15px] leading-snug font-bold group-hover:underline">
          {title}
        </span>
        <span className="mt-0.5 block text-sm text-muted-foreground tabular-nums">
          {publicFicheCount} fiches
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="mt-2.5 h-4 w-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}
