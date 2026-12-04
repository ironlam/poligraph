import Link from "next/link";
import type { ReactNode } from "react";
import { Vote } from "lucide-react";
import { VerdictStamp, navyBreakdownParts } from "@/components/factchecks/VerdictScale";
import {
  CANDIDACY_STATUS_LABELS,
  MANDATE_TYPE_LABELS,
  THEME_CATEGORY_LABELS,
  VOTE_POSITION_COLORS,
  VOTE_POSITION_LABELS,
  VOTING_RESULT_LABELS,
  feminizeRole,
} from "@/config/labels";
import { BRAND_NAVY, BRAND_PAGE, BRAND_RED } from "@/config/brand";
import { ROUTES } from "@/config/routes";
import type { AuthorIdentity, FactCheckContext } from "@/lib/data/factcheck-context";
import { cn, formatDate } from "@/lib/utils";
import { themeToSlug } from "@/lib/theme-utils";
import { buildClaimDaySegments } from "./claim-day-text";

/**
 * The context blocks of a fact-check page, grouped into numbered chapters by FactCheckChapters.
 * Each block takes the resolved context and renders nothing when its data is `null`: no empty
 * card, no placeholder. Only the look changed with the redesign, never when a block shows.
 */
type ContextProps = { context: FactCheckContext };

const POSITIONS = ["POUR", "CONTRE", "ABSTENTION"] as const;

/** A scrutin link in a vote list: 44 px tall even when its title fits on one line (AGENTS.md). */
const voteLinkClass = "inline-flex min-h-11 items-center text-primary hover:underline";
export const cardClass = "flex min-w-0 flex-col gap-3 rounded-2xl border bg-card p-5";
export const buttonClass =
  "inline-flex min-h-11 items-center justify-center rounded-lg border bg-card px-4 text-sm font-bold hover:bg-muted transition-colors";
const h3Class = "flex items-center gap-2.5 font-display text-[17px] font-bold";
const iconClass =
  "grid h-[34px] w-[34px] shrink-0 place-items-center rounded-lg bg-teinte text-primary";

/** Tricolour rule along the top edge of a card. Flat colours: the only "gradient" allowed. */
export function TricolourRule({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("flex h-1", className)}>
      <span className="flex-1" style={{ backgroundColor: BRAND_NAVY }} />
      <span className="flex-1" style={{ backgroundColor: BRAND_PAGE }} />
      <span className="flex-1" style={{ backgroundColor: BRAND_RED }} />
    </div>
  );
}

/** Numbered chapter heading: navy disc, Outfit title, a rule that starts red. */
export function ChapterHeading({ n, id, title }: { n: number; id: string; title: string }) {
  return (
    <div className="mt-7 mb-1 flex items-center gap-3">
      <span
        aria-hidden="true"
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary font-display text-[15px] font-extrabold text-primary-foreground"
      >
        {n}
      </span>
      <h2
        id={id}
        className="font-display text-xl font-extrabold tracking-tight text-primary sm:text-2xl"
      >
        {title}
      </h2>
      <span aria-hidden="true" className="flex h-0.5 flex-1">
        <span className="w-8 shrink-0" style={{ backgroundColor: BRAND_RED }} />
        <span className="flex-1 bg-border" />
      </span>
    </div>
  );
}

/** Department part of "Val-de-Marne (10)". */
function constituencyLabel(constituency: string | null): string | null {
  return constituency?.match(/^([^(]+)/)?.[1]?.trim() || null;
}

/** "Députée, Val-de-Marne, La France insoumise (LFI)": what follows the author's name. */
export function authorRoleLine(author: AuthorIdentity): string | null {
  const role =
    author.mandateTitle ??
    (author.mandateType
      ? feminizeRole(MANDATE_TYPE_LABELS[author.mandateType], author.civility)
      : null);
  const parts = [
    role,
    constituencyLabel(author.constituency),
    author.party ? `${author.party.name} (${author.party.shortName})` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

export function sitsInParliament(author: AuthorIdentity): boolean {
  return author.mandateType === "DEPUTE" || author.mandateType === "SENATEUR";
}

function positionsText(participation: Record<(typeof POSITIONS)[number], number>): string {
  return POSITIONS.filter((p) => participation[p] > 0)
    .map((p) => `${VOTE_POSITION_LABELS[p].toLowerCase()} ${participation[p]}`)
    .join(", ");
}

function VotePill({ position, count }: { position: (typeof POSITIONS)[number]; count?: number }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border px-2 text-xs font-bold",
        VOTE_POSITION_COLORS[position]
      )}
    >
      {VOTE_POSITION_LABELS[position]}
      {count !== undefined && ` ${count}`}
    </span>
  );
}

/** A person's record on navy, under the tricolour rule. */
export function RecordBlock({ context }: ContextProps) {
  const { author, record } = context;
  if (!author || !record) return null;
  const fmt = (n: number) => n.toLocaleString("fr-FR");
  const parts = navyBreakdownParts(record.breakdown).filter((p) => p.value > 0);
  const plural = record.total > 1;

  return (
    <section
      aria-labelledby="fc-record"
      className="relative flex min-w-0 flex-[999_1_520px] flex-col gap-3.5 overflow-hidden rounded-2xl p-5 text-white sm:p-6"
      style={{ backgroundColor: BRAND_NAVY }}
    >
      <TricolourRule className="absolute inset-x-0 top-0" />
      <h3 id="fc-record" className="font-display text-lg font-bold">
        Les déclarations de {author.fullName} vérifiées
      </h3>
      <div className="flex flex-wrap items-center gap-6">
        <p className="flex items-baseline gap-3">
          <strong className="font-display text-5xl font-extrabold leading-none tabular-nums sm:text-[56px]">
            {fmt(record.total)}
          </strong>
          <span className="text-sm leading-snug text-white/85">
            déclaration{plural ? "s" : ""}, par {record.sources.length} rédaction
            {record.sources.length > 1 ? "s" : ""} :<br />
            {record.sources.map((s) => `${s.name} (${s.count})`).join(", ")}
          </span>
        </p>
        <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-1.5">
          <div
            role="img"
            aria-label={`Sur ${plural ? "ces" : "cette"} ${fmt(record.total)} déclaration${plural ? "s" : ""} : ${parts
              .map((p) => `${p.label.toLowerCase()} ${fmt(p.value)}`)
              .join(", ")}`}
            className="flex h-2.5 gap-0.5 overflow-hidden rounded-full"
          >
            {parts.map((p) => (
              <span key={p.key} style={{ flex: p.value, backgroundColor: p.color }} />
            ))}
          </div>
          <p
            aria-hidden="true"
            className="flex flex-wrap justify-between gap-x-3 text-xs text-white/85"
          >
            {parts.map((p) => (
              <span key={p.key}>
                {p.label} : {fmt(p.value)}
              </span>
            ))}
          </p>
        </div>
      </div>
      <p className="text-[13px] leading-normal text-white/85">
        Une rédaction vérifie surtout ce qui circule : ces chiffres ne mesurent pas la fiabilité d
        {"'"}une personne.
      </p>
      {record.recent.length > 0 && (
        <div className="rounded-xl bg-card px-4 text-foreground">
          <h4 className="sr-only">
            {record.recent.length > 1
              ? "Ses dernières déclarations vérifiées"
              : "Sa dernière déclaration vérifiée"}
          </h4>
          <ul className="divide-y">
            {record.recent.map((item) => (
              <li key={item.slug}>
                <Link
                  prefetch={false}
                  href={`/factchecks/${item.slug}`}
                  className="group flex min-h-11 flex-wrap items-baseline gap-x-3 gap-y-1.5 py-2.5"
                >
                  <VerdictStamp rating={item.verdictRating} />
                  <span className="min-w-0 flex-[1_1_300px] text-sm leading-snug group-hover:underline">
                    {item.title}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {item.source}, {formatDate(item.publishedAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Link
        href={`/factchecks/politique/${author.slug}`}
        className="inline-flex min-h-11 items-center self-start rounded-lg bg-white px-4 text-sm font-bold hover:underline"
        style={{ color: BRAND_NAVY }}
      >
        Voir{" "}
        {plural ? `ses ${fmt(record.total)} déclarations vérifiées` : "sa déclaration vérifiée"}
      </Link>
    </section>
  );
}

/** First block of the "Au Parlement" chapter: the author's votes page and group. */
export function ParliamentLinkBlock({ context }: ContextProps) {
  const { author } = context;
  if (!author || !sitsInParliament(author)) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Link href={`/politiques/${author.slug}/votes`} className={buttonClass}>
        Ses votes au Parlement
      </Link>
      {author.group && (
        <p className="text-sm text-muted-foreground">
          Groupe {author.group.name} ({author.group.code})
        </p>
      )}
    </div>
  );
}

export function ClaimDayBlock({ context }: ContextProps) {
  const { author, claimDay } = context;
  if (!author || !claimDay) return null;
  const { participation } = claimDay;
  const day = new Date(`${claimDay.day}T12:00:00.000Z`);
  const date = formatDate(day);

  return (
    <section aria-labelledby="fc-claim-day" className={cn(cardClass, "flex-[1_1_400px]")}>
      <div className="flex items-center gap-3.5">
        <div
          aria-hidden="true"
          className="w-16 shrink-0 overflow-hidden rounded-lg border text-center"
        >
          <div className="bg-brand py-0.5 text-xs font-bold text-brand-foreground">
            {day.toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" })}
          </div>
          <div className="py-1 font-display text-[26px] font-extrabold text-primary">
            {day.getUTCDate()}
          </div>
        </div>
        <div>
          <h3 id="fc-claim-day" className={h3Class}>
            Le jour de la déclaration
          </h3>
          <p className="text-sm text-muted-foreground">{date}</p>
        </div>
      </div>
      <p className="text-[15px] leading-relaxed">
        {buildClaimDaySegments(claimDay.chambers, author.fullName, participation.total).map(
          (segment, i) =>
            segment.href ? (
              <Link
                key={i}
                prefetch={false}
                href={segment.href}
                className="text-primary hover:underline"
              >
                {segment.text}
              </Link>
            ) : (
              <span key={i}>{segment.text}</span>
            )
        )}
      </p>
      <p className="flex flex-wrap items-center gap-1.5">
        <span className="sr-only">Ses positions ce jour-là : </span>
        {POSITIONS.filter((p) => participation[p] > 0).map((p) => (
          <VotePill key={p} position={p} count={participation[p]} />
        ))}
      </p>
      {claimDay.sample.length > 0 && (
        <ul className="divide-y border-t text-sm">
          {claimDay.sample.map((vote, i) => (
            <li key={vote.scrutinSlug ?? i} className="flex items-baseline gap-2.5 py-1">
              <VotePill position={vote.position} />
              <span className="flex min-w-0 flex-col">
                {vote.scrutinSlug ? (
                  <Link
                    prefetch={false}
                    href={ROUTES.voteDetail(vote.scrutinSlug)}
                    className={voteLinkClass}
                  >
                    {vote.scrutinTitle}
                  </Link>
                ) : (
                  <span className="py-2">{vote.scrutinTitle}</span>
                )}
                <span className="-mt-2 pb-1 text-xs text-muted-foreground">
                  {VOTING_RESULT_LABELS[vote.result]}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Les scrutins du même jour ne portent pas forcément sur le sujet de la déclaration.
      </p>
      <Link
        href={ROUTES.voteDetail(claimDay.day)}
        className={cn(buttonClass, "mt-auto self-start")}
      >
        Tous les scrutins du {date}
      </Link>
    </section>
  );
}

/** Shown only for a theme validated in the admin: a theme proposed by the model never reaches it. */
export function ThemeVotesBlock({ context }: ContextProps) {
  const { author, themeVotes } = context;
  if (!author || !themeVotes) return null;
  const { participation, theme } = themeVotes;
  const label = THEME_CATEGORY_LABELS[theme];
  const n = participation.total;
  const segments = POSITIONS.filter((p) => participation[p] > 0);
  const barColor = {
    POUR: "var(--vote-pour)",
    CONTRE: "var(--vote-contre)",
    ABSTENTION: "var(--vote-abstention)",
  };

  return (
    <section aria-labelledby="fc-theme-votes" className={cn(cardClass, "flex-[1_1_400px]")}>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h3 id="fc-theme-votes" className={h3Class}>
          Ses votes sur ce thème
        </h3>
        <span className="inline-flex rounded-full bg-primary px-3 py-1 text-[13px] font-bold text-primary-foreground">
          {label}
        </span>
      </div>
      <p className="text-[15px] leading-relaxed">
        Thème de la déclaration : <strong>{label}</strong>. {author.fullName} a pris part à{" "}
        {n.toLocaleString("fr-FR")} scrutin{n > 1 ? "s" : ""} classé{n > 1 ? "s" : ""} sous ce
        thème.
      </p>
      {segments.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div
            role="img"
            aria-label={`Ses positions sur ce thème : ${positionsText(participation)}`}
            className="flex h-2.5 gap-0.5 overflow-hidden rounded-full"
          >
            {segments.map((p) => (
              <span key={p} style={{ flex: participation[p], backgroundColor: barColor[p] }} />
            ))}
          </div>
          <p
            aria-hidden="true"
            className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground"
          >
            {segments.map((p) => (
              <span key={p}>
                {VOTE_POSITION_LABELS[p]} {participation[p]}
              </span>
            ))}
          </p>
        </div>
      )}
      {themeVotes.recent.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold">
            {themeVotes.recent.length > 1 ? "Ses derniers votes" : "Son dernier vote"} sur ce thème
            {themeVotes.recentExcludesAmendments ? ", hors amendements" : ""}
          </h4>
          <ul className="mt-1 divide-y border-t text-sm">
            {themeVotes.recent.map((vote, i) => (
              <li key={vote.scrutinSlug ?? i} className="flex items-baseline gap-2.5 py-1">
                <VotePill position={vote.position} />
                <span className="flex min-w-0 flex-col">
                  {vote.scrutinSlug ? (
                    <Link
                      prefetch={false}
                      href={ROUTES.voteDetail(vote.scrutinSlug)}
                      className={voteLinkClass}
                    >
                      {vote.scrutinTitle}
                    </Link>
                  ) : (
                    <span className="py-2">{vote.scrutinTitle}</span>
                  )}
                  <span className="-mt-2 pb-1 text-xs text-muted-foreground">
                    {formatDate(vote.votingDate)}, {VOTING_RESULT_LABELS[vote.result].toLowerCase()}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs leading-normal text-muted-foreground">
        Le thème de la déclaration a été relu par Poligraph ; celui des scrutins est attribué
        automatiquement. Un scrutin du même thème ne porte pas forcément sur le sujet précis de la
        déclaration.
      </p>
      <Link
        href={ROUTES.voteTheme(themeToSlug(theme))}
        className={cn(buttonClass, "mt-auto self-start")}
      >
        Tous les scrutins classés « {label} »
      </Link>
    </section>
  );
}

export function CandidacyBlock({ context }: ContextProps) {
  const { author, candidacy } = context;
  if (!author || !candidacy) return null;

  return (
    <section
      aria-labelledby="fc-candidacy"
      className={cn(cardClass, "relative flex-[1_1_260px] overflow-hidden pt-6")}
    >
      <TricolourRule className="absolute inset-x-0 top-0" />
      <h3 id="fc-candidacy" className={h3Class}>
        <span aria-hidden="true" className={iconClass}>
          <Vote className="h-[18px] w-[18px]" />
        </span>
        Présidentielle 2027
      </h3>
      <p className="text-sm">
        Statut : <strong>{CANDIDACY_STATUS_LABELS[candidacy.status]}</strong>
      </p>
      <Link
        href={`/elections/presidentielle-2027/candidats/${author.slug}`}
        className={cn(buttonClass, "mt-auto")}
      >
        Sa fiche de candidature
      </Link>
    </section>
  );
}

export function ProgrammeThemeBlock({ context }: ContextProps) {
  const { author, themeProgramme } = context;
  if (!author || !themeProgramme?.measures.length) return null;

  return (
    <section aria-labelledby="fc-theme-programme" className={cn(cardClass, "flex-[1.4_1_320px]")}>
      <h3 id="fc-theme-programme" className={h3Class}>
        Son programme 2027 sur ce thème
      </h3>
      <p className="text-sm text-muted-foreground">
        Thème de la déclaration :{" "}
        <strong className="text-foreground">{THEME_CATEGORY_LABELS[themeProgramme.theme]}</strong>.
      </p>
      <ol className="text-sm">
        {themeProgramme.measures.map((measure, i) => (
          <li key={measure.slug} className="border-t">
            <Link
              prefetch={false}
              href={`/elections/presidentielle-2027/mesures/${measure.slug}`}
              className="flex min-h-11 items-center gap-3 py-1.5 hover:underline"
            >
              <span
                aria-hidden="true"
                className="font-display font-extrabold text-brand-on-surface"
              >
                {String(i + 1).padStart(2, "0")}
              </span>
              {measure.text}
            </Link>
          </li>
        ))}
      </ol>
      <Link
        href={`/elections/presidentielle-2027/candidats/${author.slug}`}
        className={cn(buttonClass, "mt-auto self-start")}
      >
        Sa fiche de candidature
      </Link>
    </section>
  );
}

export function PartyBlock({ context }: ContextProps) {
  const { author, party } = context;
  if (!author || !party) return null;

  return (
    <section aria-labelledby="fc-party" className={cn(cardClass, "flex-[1_1_260px]")}>
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-primary font-display text-sm font-extrabold text-primary-foreground"
        >
          {party.shortName}
        </span>
        <h3 id="fc-party" className={h3Class}>
          Son parti
        </h3>
      </div>
      <p className="text-sm leading-normal">
        Parti actuel de {author.fullName} : <strong>{party.name}</strong>. Les rédactions suivies
        par Poligraph ont vérifié {party.factCheckCount.toLocaleString("fr-FR")} déclaration
        {party.factCheckCount > 1 ? "s" : ""} de {party.personCount.toLocaleString("fr-FR")}{" "}
        personnalité{party.personCount > 1 ? "s" : ""} rattachée{party.personCount > 1 ? "s" : ""} à
        ce parti.
      </p>
      {party.slug && (
        <Link href={`/partis/${party.slug}`} className={cn(buttonClass, "mt-auto")}>
          Page du parti
        </Link>
      )}
    </section>
  );
}

/** Method note, a grey footer across the page: the counting rule only when a record is shown. */
export async function MethodNote({
  context,
  source,
}: {
  context: Promise<FactCheckContext>;
  source: string;
}) {
  const { author, record } = await context;
  return (
    <footer className="mt-10 bg-muted">
      <div className="container mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 pt-6 pb-8">
        <div className="flex max-w-2xl flex-col gap-2 text-sm leading-relaxed text-muted-foreground-strong">
          <div aria-hidden="true" className="flex h-1 w-10 overflow-hidden rounded-full">
            <span className="flex-1" style={{ backgroundColor: BRAND_NAVY }} />
            <span className="flex-1" style={{ backgroundColor: BRAND_PAGE }} />
            <span className="flex-1" style={{ backgroundColor: BRAND_RED }} />
          </div>
          <p>
            Le verdict provient de {source}. Poligraph ne produit pas ses propres vérifications.
          </p>
          {author && record && (
            <p>
              Les effectifs comptent les déclarations attribuées à {author.fullName} et rattachées à
              sa fiche, dans les fact-checks des rédactions suivies par Poligraph. Une rédaction
              vérifie surtout ce qui circule : ces chiffres ne mesurent pas la fiabilité d{"'"}une
              personne.
            </p>
          )}
        </div>
        <p className="flex flex-wrap gap-x-4 text-sm font-bold">
          <Link href="/methodologie" className="inline-flex min-h-11 items-center text-link">
            Notre méthode
          </Link>
          <Link href="/signaler" className="inline-flex min-h-11 items-center text-link">
            Signaler une erreur
          </Link>
        </p>
      </div>
    </footer>
  );
}

export function ChapterRow({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-stretch gap-5">{children}</div>;
}
