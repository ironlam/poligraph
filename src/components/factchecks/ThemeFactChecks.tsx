import type { ReactNode } from "react";
import { SearchCheck } from "lucide-react";
import { ActionLink } from "@/components/ui/ActionLink";
import { ChapterHeading } from "@/components/ui/ChapterHeading";
import type { ThemeFactChecks as ThemeFactChecksData } from "@/lib/data/factcheck-theme";
import { cn } from "@/lib/utils";
import { FactCheckCard } from "./FactCheckCard";

/**
 * The latest fact-checks of one theme, on a page that presents that theme. The verdicts belong to
 * the outlets, and the closing sentence says what such a list measures: what newsrooms chose to
 * check, never how reliable a person is. Renders nothing without a fact-check.
 */
export function ThemeFactChecks({
  id,
  title,
  intro,
  data,
  className,
}: {
  id: string;
  title: string;
  /** What the list holds, written by the page: the population differs from one page to another. */
  intro: ReactNode;
  data: ThemeFactChecksData;
  className?: string;
}) {
  if (data.items.length === 0) return null;

  return (
    <section id={id} aria-labelledby={`${id}-titre`} className={cn("scroll-mt-32", className)}>
      <ChapterHeading icon={SearchCheck} id={`${id}-titre`} title={title} className="mt-0" />
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{intro}</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {data.items.map((item) => (
          <FactCheckCard key={item.slug} {...item} />
        ))}
      </div>
      <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
        Les verdicts sont ceux des rédactions citées. Une rédaction vérifie surtout ce qui circule :
        cette liste ne mesure pas la fiabilité d&apos;une personne.
      </p>
      <ActionLink href="/factchecks">Tous les fact-checks, par personne et par verdict</ActionLink>
    </section>
  );
}
