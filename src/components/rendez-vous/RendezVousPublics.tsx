import Link from "next/link";
import {
  CalendarDays,
  MapPin,
  Megaphone,
  Mic,
  Route,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ReportLink } from "@/components/feedback/ReportLink";
import { SECTION, SECTION_TITRE } from "@/components/territoires/classes";
import type { BlocRendezVous, RendezVous } from "@/lib/data/candidate-rendez-vous";
import { RENDEZ_VOUS_LABEL } from "@/lib/territoires/evenements";

const ICONE: Record<RendezVous["forme"], LucideIcon> = {
  REUNION_PUBLIQUE: Megaphone,
  MEETING: Mic,
  DEPLACEMENT: Route,
};

const MOIS_COURT = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" });
const DATE_LONGUE = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" });
const date = (iso: string) => new Date(`${iso}T00:00:00Z`);

/**
 * Visible at rest, as a phone never hovers: link colour and underline (`link-inline`, globals.css).
 * 44 px tall for touch. The icon stays outside the underline.
 */
const LIEN_LIGNE = "inline-flex min-h-11 items-center gap-1.5 text-sm text-link";
const LIEN_PHRASE = "link-inline inline-flex min-h-11 items-center";

function Source({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LIEN_PHRASE}>
      {children}
      <span className="sr-only"> (nouvel onglet)</span>
    </a>
  );
}

type PageRendezVous = "fiche" | "commune";

/** What changes from one page to the other: the frame of the page, and one sentence in the plural. */
const HABILLAGE = {
  fiche: {
    section: "space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5",
    titre: "font-display text-lg font-extrabold leading-tight",
    ou: "",
    annonceurs: "par la campagne sur son site officiel",
  },
  commune: {
    section: `space-y-3 ${SECTION}`,
    titre: SECTION_TITRE,
    ou: " dans la commune",
    annonceurs: "par les campagnes sur leur site officiel",
  },
} satisfies Record<PageRendezVous, Record<string, string>>;

function Lieu({ rdv, page }: { rdv: RendezVous; page: PageRendezVous }) {
  const contenu = (
    <>
      <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
      {page === "commune" ? (
        rdv.commune.nom
      ) : (
        <span className="link-inline">{rdv.commune.nom}</span>
      )}
    </>
  );
  // On the page of the commune, a link to the commune would lead nowhere else.
  if (page === "commune") {
    return <p className="flex items-center gap-1.5 text-sm">{contenu}</p>;
  }
  return (
    <Link href={rdv.commune.href} prefetch={false} className={LIEN_LIGNE}>
      {contenu}
    </Link>
  );
}

function Candidat({ candidat }: { candidat: NonNullable<RendezVous["candidat"]> }) {
  const contenu = (
    <>
      <UserRound className="h-4 w-4 shrink-0" aria-hidden="true" />
      {candidat.href ? <span className="link-inline">{candidat.nom}</span> : candidat.nom}
    </>
  );
  if (!candidat.href) return <p className="flex items-center gap-1.5 text-sm">{contenu}</p>;
  return (
    <Link href={candidat.href} prefetch={false} className={LIEN_LIGNE}>
      {contenu}
    </Link>
  );
}

function Cartes({
  liste,
  aVenir,
  page,
}: {
  liste: RendezVous[];
  aVenir: boolean;
  page: PageRendezVous;
}) {
  return (
    <ul className="grid gap-2.5 sm:grid-cols-3 sm:gap-3">
      {liste.map((rdv) => (
        <Carte key={rdv.id} rdv={rdv} aVenir={aVenir} page={page} />
      ))}
    </ul>
  );
}

function Carte({ rdv, aVenir, page }: { rdv: RendezVous; aVenir: boolean; page: PageRendezVous }) {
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
        {rdv.candidat && <Candidat candidat={rdv.candidat} />}
        <Lieu rdv={rdv} page={page} />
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
 * Public meetings, on the fiche of a candidate or on the page of a commune: the same line on both.
 * Server-rendered, no new address: a meeting links to its commune from the fiche, and to the fiche
 * from the commune. The caller renders nothing when there is none.
 */
export function RendezVousPublics({
  rendezVous,
  page,
}: {
  rendezVous: BlocRendezVous;
  page: PageRendezVous;
}) {
  const { aVenir, cartes, suite = [], totalAVenir, passes } = rendezVous;
  const habillage = HABILLAGE[page];
  return (
    <section aria-labelledby="rendez-vous-titre" className={habillage.section}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {page === "fiche" && (
          <span
            aria-hidden="true"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
          >
            <CalendarDays className="h-[1.125rem] w-[1.125rem]" />
          </span>
        )}
        <h2 id="rendez-vous-titre" className={habillage.titre}>
          {`${aVenir ? "Prochains" : "Derniers"} rendez-vous publics${habillage.ou}`}
        </h2>
        {totalAVenir > cartes.length && (
          <span className="text-xs text-muted-foreground">
            {cartes.length} sur {totalAVenir} annoncés
          </span>
        )}
      </div>

      <Cartes liste={cartes} aVenir={aVenir} page={page} />

      {suite.length > 0 && (
        <details className="text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center text-primary">
            Rendez-vous suivants ({suite.length})
          </summary>
          <Cartes liste={suite} aVenir={aVenir} page={page} />
        </details>
      )}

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
                {page === "commune" ? (
                  rdv.commune.nom
                ) : (
                  <Link href={rdv.commune.href} prefetch={false} className={LIEN_PHRASE}>
                    {rdv.commune.nom}
                  </Link>
                )}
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
        Rendez-vous annoncés {habillage.annonceurs}. Poligraph les reprend tels qu&apos;ils sont
        publiés et précise quand un titre de presse les a confirmés. Chaque mention renvoie à sa
        source.{" "}
        <ReportLink className="inline-flex min-h-11 items-center underline hover:text-primary" />
      </p>
    </section>
  );
}
