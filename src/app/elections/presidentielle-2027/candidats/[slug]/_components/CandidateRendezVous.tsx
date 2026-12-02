import Link from "next/link";
import { CalendarDays, MapPin, Megaphone, Mic, Route, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ReportLink } from "@/components/feedback/ReportLink";
import type { RendezVous, RendezVousCandidat } from "@/lib/data/candidate-rendez-vous";
import { RENDEZ_VOUS_LABEL } from "@/lib/territoires/evenements";

const ICONE: Record<RendezVous["forme"], LucideIcon> = {
  REUNION_PUBLIQUE: Megaphone,
  MEETING: Mic,
  DEPLACEMENT: Route,
};

const MOIS_COURT = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" });
const DATE_LONGUE = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" });
const date = (iso: string) => new Date(`${iso}T00:00:00Z`);

const LIEN = "inline-flex min-h-11 items-center gap-1.5 text-primary underline-offset-4";

function Source({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`${LIEN} underline`}>
      {children}
      <span className="sr-only"> (nouvel onglet)</span>
    </a>
  );
}

function Carte({ rdv, aVenir }: { rdv: RendezVous; aVenir: boolean }) {
  const Icone = ICONE[rdv.forme];
  const jour = date(rdv.date);
  return (
    <li className="flex overflow-hidden rounded-lg border border-border bg-card sm:flex-col">
      {/* The date is the fact a reader looks for: navy while it is to come, grey once past. */}
      <time
        dateTime={rdv.date}
        className={`flex w-[4.75rem] shrink-0 flex-col items-center justify-center gap-0.5 px-1 py-2.5 sm:w-auto sm:flex-row sm:items-baseline sm:gap-2 sm:px-4 ${
          aVenir ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
        }`}
      >
        <span className="font-display text-3xl font-extrabold leading-none tabular-nums">
          {jour.getUTCDate()}
        </span>
        <span className="text-center text-xs font-bold uppercase tracking-wider">
          {MOIS_COURT.format(jour)} {jour.getUTCFullYear()}
        </span>
      </time>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5 px-3 py-2.5 sm:px-4">
        <p className="flex items-center gap-2 text-[0.9375rem] font-bold">
          <Icone className="h-[1.125rem] w-[1.125rem] shrink-0 text-primary" aria-hidden="true" />
          {RENDEZ_VOUS_LABEL[rdv.forme].nom}
        </p>
        <Link
          href={rdv.commune.href}
          prefetch={false}
          className={`${LIEN} text-sm hover:underline`}
        >
          <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
          {rdv.commune.nom}
        </Link>
        {/* The status is the link to its own proof: the announcement, or the article. */}
        <a
          href={rdv.presseUrl ?? rdv.annonceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center"
        >
          <Badge variant={rdv.confirme ? "secondary" : "outline"} className="underline">
            {rdv.confirme ? "Confirmé par la presse" : "Annoncé"}
          </Badge>
          <span className="sr-only">
            {" "}
            : {rdv.presseUrl ? "lire l'article" : "voir l'annonce"} (nouvel onglet)
          </span>
        </a>
      </div>
    </li>
  );
}

/**
 * Public meetings of the candidate, under the synthesis. Server-rendered, no new address: each
 * meeting links to the page of its commune. The caller renders nothing when there is none.
 */
export function CandidateRendezVous({ rendezVous }: { rendezVous: RendezVousCandidat }) {
  const { aVenir, cartes, totalAVenir, passes } = rendezVous;
  return (
    <section
      aria-labelledby="rendez-vous-titre"
      className="space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span
          aria-hidden="true"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
        >
          <CalendarDays className="h-[1.125rem] w-[1.125rem]" />
        </span>
        <h2 id="rendez-vous-titre" className="font-display text-lg font-extrabold leading-tight">
          {aVenir ? "Prochains rendez-vous publics" : "Derniers rendez-vous publics"}
        </h2>
        {totalAVenir > cartes.length && (
          <span className="text-xs text-muted-foreground">
            {cartes.length} sur {totalAVenir} annoncés
          </span>
        )}
      </div>

      <ul className="grid gap-2.5 sm:grid-cols-3 sm:gap-3">
        {cartes.map((rdv) => (
          <Carte key={rdv.id} rdv={rdv} aVenir={aVenir} />
        ))}
      </ul>

      {passes.length > 0 && (
        <details className="text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center text-primary">
            Rendez-vous passés ({passes.length})
          </summary>
          <ul className="text-muted-foreground-strong">
            {passes.map((rdv) => (
              <li key={rdv.id}>
                <time dateTime={rdv.date}>{DATE_LONGUE.format(date(rdv.date))}</time> :{" "}
                {RENDEZ_VOUS_LABEL[rdv.forme][rdv.confirme ? "tenu" : "annonce"]},{" "}
                <Link href={rdv.commune.href} prefetch={false} className={`${LIEN} underline`}>
                  {rdv.commune.nom}
                </Link>
                . <Source href={rdv.annonceUrl}>Annonce</Source>
                {rdv.presseUrl && (
                  <>
                    {" "}
                    <Source href={rdv.presseUrl}>Article de presse</Source>
                  </>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      <p className="text-xs text-muted-foreground">
        Rendez-vous annoncés par la campagne sur son site officiel. Poligraph les reprend tels
        qu&apos;ils sont publiés et précise quand un titre de presse les a confirmés. Chaque mention
        renvoie à sa source.{" "}
        <ReportLink className="inline-flex min-h-11 items-center underline hover:text-primary" />
      </p>
    </section>
  );
}
