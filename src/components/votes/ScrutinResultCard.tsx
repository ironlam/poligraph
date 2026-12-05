import Link from "next/link";
import { ExternalLink, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { requiredMajority } from "@/lib/votes/motions-de-censure";
import type { OfficialSource } from "@/lib/votes/scrutin-provenance";

interface ScrutinResultCardProps {
  votesFor: number;
  votesAgainst: number;
  votesAbstain: number;
  /** Official result, shown as a pill next to the heading. Optional: without it, no pill. */
  result?: "ADOPTED" | "REJECTED";
  /** Source institutionnelle, ou `null` quand le lien n'en est pas une. */
  source: OfficialSource | null;
  /** Link recorded with the scrutin when it is not institutional: shown, never called official. */
  otherSourceUrl?: string | null;
  /** Détecté sur le titre officiel du scrutin. */
  isMotionDeCensure: boolean;
  /**
   * Sièges pourvus le jour du vote, somme des effectifs du décompte officiel par groupe. La
   * majorité requise en découle (289 avec 577 députés, moins avec des sièges vacants). `null`
   * quand le décompte n'est pas lisible : le seuil n'est alors pas affiché.
   */
  seatsFilled: number | null;
  /** The « mon député » search, only while that page exists and for the Assemblée. */
  monDeputeHref?: string | null;
  className?: string;
}

const RESULT_TONE = { ADOPTED: "var(--vote-pour)", REJECTED: "var(--vote-contre)" } as const;
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/**
 * Bloc A de la page de scrutin : ce que l'institution a publié, en tête de page. Quand le lien ne
 * pointe pas vers un site institutionnel, le bloc ne s'intitule pas « officiel ». Les couleurs
 * viennent des tokens `--vote-*` ; chaque part est aussi écrite en chiffres et en mots.
 */
export function ScrutinResultCard({
  votesFor,
  votesAgainst,
  votesAbstain,
  result,
  source,
  otherSourceUrl,
  isMotionDeCensure,
  seatsFilled,
  monDeputeHref,
  className,
}: ScrutinResultCardProps) {
  const required = seatsFilled ? requiredMajority([seatsFilled]) : null;
  const total = votesFor + votesAgainst + votesAbstain;
  const parts = [
    { key: "pour", count: votesFor, label: "pour", color: "var(--vote-pour)" },
    { key: "contre", count: votesAgainst, label: "contre", color: "var(--vote-contre)" },
    {
      key: "abstention",
      count: votesAbstain,
      label: votesAbstain > 1 ? "abstentions" : "abstention",
      color: "var(--vote-abstention)",
    },
  ];
  const sourceHref = source?.url ?? otherSourceUrl ?? null;

  return (
    <section
      aria-labelledby="sc-resultat"
      className={cn(
        "grid gap-6 rounded-2xl border bg-card p-4 shadow-sm sm:p-6 md:grid-cols-[minmax(0,1fr)_17rem] md:items-center",
        className
      )}
    >
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="sc-resultat" className="font-display text-lg font-bold">
            {source ? "Résultat officiel" : "Résultat du vote"}
          </h2>
          {result ? (
            <span
              className="inline-flex items-center rounded-full border px-3.5 py-0.5 font-display text-lg font-extrabold"
              style={{
                borderColor: RESULT_TONE[result],
                backgroundColor: `color-mix(in srgb, ${RESULT_TONE[result]} 14%, transparent)`,
              }}
            >
              {result === "ADOPTED" ? "Adopté" : "Rejeté"}
            </span>
          ) : null}
        </div>

        {isMotionDeCensure ? (
          <div className="space-y-3">
            <div
              role="img"
              aria-label={
                required
                  ? `${votesFor} voix pour la censure, ${required} nécessaires`
                  : `${votesFor} voix pour la censure`
              }
              className="relative h-3.5 overflow-hidden rounded-full bg-muted"
            >
              <span
                className="block h-full"
                style={{
                  width: required ? `${Math.min((votesFor / required) * 100, 100)}%` : "100%",
                  backgroundColor: "var(--vote-pour)",
                }}
              />
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span>{votesFor} voix pour la censure</span>
              {required && (
                <span className="text-muted-foreground tabular-nums">
                  {required} nécessaires (majorité absolue)
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Une motion de censure n{"'"}est adoptée que si elle recueille la majorité absolue des
              membres composant l{"'"}Assemblée
              {required ? ` (${required} sur ${seatsFilled} sièges pourvus ce jour-là)` : ""}. Seuls
              les députés favorables à la censure votent.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <div
              role="img"
              aria-label={`${votesFor} pour, ${votesAgainst} contre, ${plural(votesAbstain, "abstention", "abstentions")} sur ${total} votants`}
              className="flex h-3.5 gap-0.5 overflow-hidden rounded-full bg-muted"
            >
              {parts.map((p) =>
                p.count > 0 ? (
                  <span
                    key={p.key}
                    className="h-full"
                    style={{ flexGrow: p.count, flexBasis: 0, backgroundColor: p.color }}
                  />
                ) : null
              )}
            </div>
            <p aria-hidden="true" className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {parts.map((p) => (
                <span key={p.key} className="inline-flex items-baseline gap-1.5">
                  <span
                    className="h-2.5 w-2.5 self-center rounded-full"
                    style={{ backgroundColor: p.color }}
                  />
                  <strong className="font-display text-xl font-extrabold tabular-nums">
                    {p.count}
                  </strong>
                  {p.label}
                </span>
              ))}
            </p>
          </div>
        )}

        <div className="space-y-1 text-xs text-muted-foreground">
          <p>
            {total} votants : somme, calculée par PoliGraph, des pour, des contre et des abstentions
            (hors non-votants).
          </p>
          <p>
            {source
              ? "Le titre, la date, le résultat et les trois décomptes sont importés depuis la source indiquée. Le thème, le type de scrutin et les synthèses sont produits par PoliGraph."
              : "Le lien enregistré ne mène pas à un site institutionnel : ces chiffres ne sont pas présentés comme officiels."}
          </p>
        </div>
      </div>

      {monDeputeHref || sourceHref ? (
        <div className="flex flex-col gap-2">
          {/* Two steps, and the wording says so: the search finds the deputy sitting today, who is
              not always the one who sat on the day of this vote. */}
          {monDeputeHref ? (
            <Link
              href={monDeputeHref}
              prefetch={false}
              className="flex min-h-12 items-center gap-3 rounded-xl bg-primary px-4 py-2 text-primary-foreground outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <MapPin aria-hidden="true" className="h-5 w-5 shrink-0" />
              <span className="min-w-0">
                <span className="block font-bold">Comment a voté mon député ?</span>
                <span className="block text-xs opacity-85">
                  Trouvez-le par code postal, puis ses votes
                </span>
              </span>
            </Link>
          ) : null}
          {sourceHref ? (
            <a
              href={sourceHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              {source
                ? source.label === "Sénat"
                  ? "Voir sur le site du Sénat"
                  : "Voir sur le site de l'Assemblée"
                : "Voir le lien enregistré"}
              <span className="sr-only"> (nouvel onglet)</span>
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
            </a>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
