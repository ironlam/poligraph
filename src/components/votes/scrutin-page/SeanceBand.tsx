import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { BandItem, SeanceBandView } from "@/lib/votes/seance-band";

interface SeanceBandProps {
  band: SeanceBandView;
  /** « 3 décembre 2026 » */
  dayLabel: string;
  /** Date archive of the voting day, linked when the band shows a window only. */
  dayArchiveHref: string;
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The public scrutins of this dossier in the same sitting, one 44 px box each, this vote outlined.
 * Every box is a real link with a complete label; the colour is repeated in words by the legend
 * and by each label.
 */
export function SeanceBand({ band, dayLabel, dayArchiveHref }: SeanceBandProps) {
  return (
    <section aria-labelledby="sc-seance" className="mt-6 rounded-xl border bg-card p-4 sm:p-6">
      <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
        <h3 id="sc-seance" className="font-display text-lg font-bold">
          Ce vote dans la séance du {dayLabel}
        </h3>
        <p className="text-sm text-muted-foreground">
          {plural(band.total, "scrutin public", "scrutins publics")} sur ce texte :{" "}
          {plural(band.adopted, "adopté", "adoptés")}, {plural(band.rejected, "rejeté", "rejetés")}
        </p>
      </div>

      <ol
        aria-label={
          band.windowed
            ? `${band.items.length} des ${band.total} scrutins de la séance sur ce texte, autour de ce vote, dans l'ordre`
            : `Les ${band.total} scrutins de la séance sur ce texte, dans l'ordre`
        }
        className="flex flex-wrap gap-1"
      >
        {band.items.map((item) => (
          <li key={item.id}>
            <Link
              href={item.href}
              prefetch={false}
              aria-label={item.ariaLabel}
              title={item.ariaLabel}
              aria-current={item.isCurrent ? "page" : undefined}
              className={cn(
                "block h-11 w-11 rounded-md outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
                item.isCurrent
                  ? "bg-card shadow-[inset_0_0_0_3px_var(--brand)]"
                  : item.adopted
                    ? "bg-primary"
                    : "border border-muted-foreground/40 bg-muted"
              )}
            />
          </li>
        ))}
      </ol>

      <div className="mt-3 flex flex-col gap-2 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-3 w-3 rounded-sm bg-primary" />
            Adopté
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-3 w-3 rounded-sm border border-muted-foreground/40 bg-muted"
            />
            Rejeté
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-3 w-3 rounded-sm bg-card shadow-[inset_0_0_0_2px_var(--brand)]"
            />
            Ce vote
          </span>
        </span>
        <span>
          Premier vote : n° {band.first.sequence}, {band.first.subject}. Ce vote : n°{" "}
          {band.items.find((i) => i.isCurrent)!.sequence},{" "}
          {!band.next
            ? "le dernier enregistré"
            : band.rank === 1
              ? `le premier sur ${band.total}`
              : `le ${band.rank}e sur ${band.total}`}
          .
        </span>
      </div>

      {band.windowed ? (
        <p className="mt-3 text-sm">
          <Link href={dayArchiveHref} prefetch={false} className="text-link hover:underline">
            Voir tous les scrutins du {dayLabel}
          </Link>
        </p>
      ) : null}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {band.previous ? (
          <NeighbourLink item={band.previous} direction="previous" />
        ) : (
          <NoNeighbour>Ce vote est le premier de la séance sur ce texte.</NoNeighbour>
        )}
        {band.next ? (
          <NeighbourLink item={band.next} direction="next" />
        ) : (
          <NoNeighbour>
            Aucun autre scrutin public enregistré sur ce texte dans cette séance à ce jour.
          </NoNeighbour>
        )}
      </div>
    </section>
  );
}

function NeighbourLink({ item, direction }: { item: BandItem; direction: "previous" | "next" }) {
  const label = direction === "previous" ? "Vote précédent" : "Vote suivant";
  return (
    <Link
      href={item.href}
      prefetch={false}
      className={cn(
        "flex min-h-14 items-center gap-2 rounded-lg border p-3 outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring",
        direction === "next" && "sm:flex-row-reverse sm:text-right"
      )}
    >
      {direction === "previous" ? (
        <ChevronLeft aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
      ) : (
        <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-muted-foreground">
          {label}, n° {item.sequence} · {item.adopted ? "Adopté" : "Rejeté"}
        </span>
        <span className="block text-sm font-semibold">{upperFirst(item.subject)}</span>
      </span>
    </Link>
  );
}

function NoNeighbour({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex min-h-14 items-center rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
      {children}
    </p>
  );
}
