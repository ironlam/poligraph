import type { ReactNode } from "react";
import { BandeauFilAriane, RubriqueBandeau } from "@/components/ui/RubriqueBandeau";

/**
 * Navy header shared by the pages of the votes section (listing, themes, archives): breadcrumb,
 * H1, one sentence, then optional shortcuts. Same banner as the Affaires and Fact-checks landings,
 * so a reader coming from the bottom navigation recognises a section head, not a bare list.
 */
export function VotesBandeau({
  titleId,
  trail,
  title,
  intro,
  children,
}: {
  titleId: string;
  /** Steps after « Accueil ». The last one is the current page. */
  trail: { label: string; href?: string }[];
  title: ReactNode;
  /** Kept for screen readers below sm: on a phone the H1 already names the page. */
  intro?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <RubriqueBandeau labelledBy={titleId} className="mb-4 sm:mb-8" contentClassName="sm:py-8">
      <BandeauFilAriane items={trail} />
      <h1
        id={titleId}
        className="max-w-4xl font-display text-2xl font-extrabold leading-tight tracking-tight sm:mt-3 sm:text-4xl"
      >
        {title}
      </h1>
      {intro && (
        <p className="mt-2 max-w-2xl text-sm text-white/85 max-sm:sr-only sm:text-base">{intro}</p>
      )}
      {children}
    </RubriqueBandeau>
  );
}

/** Class of a shortcut link drawn on the navy banner: outlined, 44 px tall, readable at rest. */
export const BANDEAU_SHORTCUT_CLASS =
  "inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-white/40 px-2.5 py-2 sm:px-3 text-sm font-medium text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
