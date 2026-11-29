import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { SectionCard } from "@/components/territoires/CommuneSections";
import { LigneSource } from "@/components/territoires/LigneSource";
import { LIEN_BLOC } from "@/components/territoires/classes";
import type { CantonBinome, CantonTour } from "@/lib/data/territoire-canton";
import { formatCount, formatPct } from "@/lib/territoires/commune-display";
import { NUANCE_NOTE } from "@/lib/territoires/commune-elections";
import { TERRITOIRES_DONNEES_PATH } from "@/lib/territoires/paths";
import { formatDate } from "@/lib/utils";

/**
 * 2021 results of a canton, added up over its communes (lot D). Bars are neutral navy, never a
 * party colour (decision 8 of #1052). « En tête » is the most votes of the last round held: the
 * page states no winner, which the register section names.
 */

const tourLabel = (round: 1 | 2) => (round === 1 ? "1er tour" : "2d tour");

function BinomeLigne({ b, enTete }: { b: CantonBinome; enTete: boolean }) {
  return (
    <li
      className={
        enTete ? "-mx-3 rounded-xl bg-primary/5 px-3 py-3" : "border-t border-border/60 py-3"
      }
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 text-sm">
          <span className="font-semibold">{b.name}</span>
          {b.nuance && <span className="text-muted-foreground">{` · nuance ${b.nuance}`}</span>}
          {enTete && (
            <span className="ml-2 inline-block rounded-full bg-primary px-2 py-0.5 align-middle text-[0.7rem] font-semibold uppercase tracking-wide text-primary-foreground">
              En tête
            </span>
          )}
        </p>
        <p className="shrink-0 text-sm tabular-nums">
          {b.pct != null && (
            <span
              className={enTete ? "font-display text-lg font-bold text-primary" : "font-semibold"}
            >
              {formatPct(b.pct)}
            </span>
          )}
          <span className="text-muted-foreground">{` · ${formatCount(b.votes)} voix`}</span>
        </p>
      </div>
      {b.pct != null && (
        <div className="mt-2 h-2.5 w-full rounded-full bg-muted" aria-hidden="true">
          <div
            className={`h-2.5 rounded-full ${enTete ? "bg-primary" : "bg-primary/45"}`}
            style={{ width: `${Math.min(100, Math.max(0, b.pct))}%` }}
          />
        </div>
      )}
    </li>
  );
}

function TourEntete({ tour }: { tour: CantonTour }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 className="font-display text-base font-bold">
        {tourLabel(tour.round)}
        {tour.date && (
          <span className="font-sans text-sm font-normal text-muted-foreground">
            {`, ${formatDate(tour.date)}`}
          </span>
        )}
      </h3>
      <p className="text-sm text-muted-foreground tabular-nums">
        {formatCount(tour.validVotes)} suffrages exprimés
      </p>
    </div>
  );
}

function Tour({ tour, decisif }: { tour: CantonTour; decisif: boolean }) {
  return (
    <ul className="mt-2">
      {tour.binomes.map((b, i) => (
        <BinomeLigne key={`${b.name}-${i}`} b={b} enTete={decisif && i === 0} />
      ))}
    </ul>
  );
}

export function CantonResultats({
  tours,
  binomesCount,
  partagees,
  election,
  source,
}: {
  tours: CantonTour[];
  binomesCount: number;
  /** Communes of the canton that span several cantons. */
  partagees: number;
  election: { slug: string; title: string };
  source: { label: string; url: string };
}) {
  const titre = `Les résultats de ${election.title.replace(/^Élections départementales de /, "")}`;
  if (tours.length === 0) {
    return (
      <SectionCard id="resultats" title={titre}>
        <p className="text-sm">
          {binomesCount} binôme{binomesCount > 1 ? "s" : ""} se présentai
          {binomesCount > 1 ? "ent" : "t"}, mais le fichier des résultats par commune ne donne
          aucune voix pour ce canton.
        </p>
      </SectionCard>
    );
  }
  // The last round held decides: it is shown open, the first round folded under it.
  const decisif = tours[tours.length - 1]!;
  const autre = tours.length > 1 ? tours[0]! : null;
  const lus = tours.map((t) => t.importedAt).filter((d): d is string => d !== null);
  return (
    <SectionCard id="resultats" title={titre}>
      <TourEntete tour={decisif} />
      <Tour tour={decisif} decisif />
      {autre && (
        <details className="group mt-4 rounded-xl border">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
            {`1er tour : ${autre.binomes.length} binôme${autre.binomes.length > 1 ? "s" : ""}`}
            <ChevronDown
              className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
              aria-hidden="true"
            />
          </summary>
          <div className="border-t px-4 py-3">
            <TourEntete tour={autre} />
            <Tour tour={autre} decisif={false} />
          </div>
        </details>
      )}
      <div className="mt-4 space-y-2 text-sm leading-relaxed text-muted-foreground">
        <p>
          Voix additionnées sur les communes du canton. Les parts se rapportent à la somme des voix
          des binômes, c{"'"}est-à-dire aux suffrages exprimés. « En tête » signale le plus grand
          nombre de voix au dernier tour ; la page n{"'"}en déduit aucun élu.
        </p>
        <p>
          La participation n{"'"}est pas donnée : les fichiers la publient par commune entière
          {partagees > 0
            ? `, et ${partagees === 1 ? "une commune" : `${partagees} communes`} du canton ne ${partagees === 1 ? "vote" : "votent"} ici qu'en partie.`
            : ", et une commune peut s'étendre sur plusieurs cantons."}
        </p>
        <p>{NUANCE_NOTE}</p>
      </div>
      <p className="mt-1 flex flex-wrap gap-x-5">
        <Link href={`/elections/${election.slug}`} prefetch={false} className={LIEN_BLOC}>
          Résultats nationaux <span aria-hidden="true">→</span>
        </Link>
        <Link href={TERRITOIRES_DONNEES_PATH} prefetch={false} className={LIEN_BLOC}>
          Méthode <span aria-hidden="true">→</span>
        </Link>
      </p>
      <LigneSource
        className="mt-2"
        periode={
          lus.length > 0 ? `Lu le ${formatDate(lus.reduce((a, b) => (a > b ? a : b)))}` : undefined
        }
        sources={[source]}
        licence="Licence Ouverte 2.0"
      />
    </SectionCard>
  );
}
