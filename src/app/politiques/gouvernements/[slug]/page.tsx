import type { Metadata } from "next";
import { presidencyOfGovernment } from "@/config/presidencies";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ChevronRight, Download, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { ItemListJsonLd } from "@/components/seo/JsonLd";
import { SITE_URL } from "@/config/site";
import {
  EstablishedAbsenceState,
  NoEstablishedPresenceLine,
  NotEstablishedState,
  OutOfRangeState,
} from "@/components/governments/CompositionStates";
import { CompositionDatePicker } from "@/components/governments/CompositionDatePicker";
import { CopyLinkButton } from "@/components/governments/CopyLinkButton";
import { GovernmentBadges, StatusBadge } from "@/components/governments/GovernmentBadges";
import {
  GovernmentMemberCard,
  Lifespan,
  type MemberCardFunction,
} from "@/components/governments/GovernmentMemberCard";
import { PolitiquesLocalNav } from "@/components/governments/PolitiquesLocalNav";
import { RememberReturn, ReturnScrollRestorer } from "@/components/governments/RememberReturn";
import {
  appointedOn,
  displayTitle,
  entryKind,
  type EntryKind,
  episodeDates,
  formatDay,
  FUNCTION_ORDER,
  FUNCTION_SECTION_LABEL,
  governmentDatesLine,
  isPartial,
  lastDayShortcutLabel,
  personsLabel,
  plural,
  safeExternalUrl,
} from "@/components/governments/format";
import { groupVisible, type PersonGroup } from "@/components/governments/view";
import { getGovernmentEpisodesFor, getPublishedGovernments } from "@/lib/data/governments";
import { isFeatureEnabled } from "@/lib/feature-flags";
import {
  compositionAt,
  consultableRange,
  defaultCompositionDate,
  documentedChanges,
  addDays,
  lastCaretakerDay,
} from "@/lib/governments/composition";
import type {
  ActRef,
  GovernmentEpisode,
  PersonCard,
  PublishedGovernment,
} from "@/lib/governments/mapping";
import { parseCompositionDate } from "@/lib/governments/params";
import { GOUVERNEMENT_DETAIL_FILTER_KEYS } from "@/lib/seo/listing-filters";
import { hasActiveListingFilter, listingRobotsMetadata } from "@/lib/seo/listing-robots";
import type { Change, CompositionResult, DateEvidence } from "@/lib/governments/types";
import { openGraph, SEGMENT_IMAGE_FILE } from "@/lib/seo/open-graph";

const BASE = "/politiques/gouvernements";
const MAX_SHORTCUTS = 6;
// Groupes de changements (une date, un acte) affichés avant le repli.
const MAX_CHANGE_GROUPS = 8;

type SearchParams = Record<string, string | string[] | undefined>;

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const gov = (await getPublishedGovernments()).find((g) => g.slug === slug);
  if (!gov) return { title: "Gouvernement introuvable", robots: { index: false, follow: true } };
  // A historical composition is not a duplicate of the latest one (spec §8): a valid `date`
  // stays in the canonical. An invalid one is ignored by the page, so is the canonical.
  const date = parseCompositionDate(first(sp.date));
  // « | Poligraph » est ajouté par le gabarit : le titre complet reste sous 70 caractères.
  const title =
    gov.name.length <= 31 ? `${gov.name} : composition et ministres` : `${gov.name} : ministres`;
  const description =
    gov.completeness === "COMPLETE"
      ? `Composition du ${gov.name} à chaque date, avec l'acte officiel de chaque nomination, les changements documentés et la liste des participants.`
      : `Composition du ${gov.name} à chaque date, avec les actes officiels disponibles, les changements documentés et la liste des participants.`;
  const canonical = `${BASE}/${gov.slug}${date ? `?date=${date}` : ""}`;
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: openGraph({
      title: `${title} | Poligraph`,
      description,
      url: canonical,
      images: SEGMENT_IMAGE_FILE,
    }),
    twitter: { card: "summary_large_image", title, description },
    ...listingRobotsMetadata(
      hasActiveListingFilter({ date: first(sp.date) }, GOUVERNEMENT_DETAIL_FILTER_KEYS)
    ),
  };
}

// --- Sources ----------------------------------------------------------------

function actDetails(act: ActRef): string {
  let text = `signé le ${formatDay(act.signedAt)}`;
  if (act.effectiveAt && act.effectiveAt !== act.signedAt) {
    text += `, effet le ${formatDay(act.effectiveAt)}`;
  }
  if (act.journalPublishedAt) {
    text += `, publié au Journal officiel le ${formatDay(act.journalPublishedAt)}`;
    if (act.journalNumber) text += ` (${act.journalNumber})`;
  }
  return text;
}

function ActLink({ act, className }: { act: ActRef; className?: string }) {
  const href = safeExternalUrl(act.url);
  if (!href) return <>{act.label}</>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary",
        className
      )}
    >
      {act.label}
    </a>
  );
}

function ChangeSource({ change, acts }: { change: Change; acts: Map<string, ActRef> }) {
  const evidence: DateEvidence | null = change.evidence;
  if (evidence === "DATASET") {
    return (
      <>
        Date issue du jeu de données « Historique des gouvernements » (data.gouv) ; acte non vérifié
      </>
    );
  }
  if (evidence === "DERIVED") return <>Date estimée : aucun acte publié ne la fixe</>;
  if (evidence === "ACT" && safeExternalUrl(change.sourceUrl)) {
    const act = acts.get(change.sourceUrl!);
    if (act) {
      return (
        <>
          <ActLink act={act} />, {actDetails(act)}
        </>
      );
    }
    return (
      <a
        href={change.sourceUrl!}
        target="_blank"
        rel="noopener noreferrer"
        className="text-primary underline-offset-4 hover:underline"
      >
        Acte officiel
      </a>
    );
  }
  return null;
}

// --- Changes ----------------------------------------------------------------

type ChangeGroup = { key: string; date: string; act: boolean; changes: Change[] };

/**
 * Changements d'une même date et d'un même acte réunis sous un seul en-tête : la source est
 * citée une fois. Un changement sans acte (jeu de données, date estimée) garde sa propre preuve.
 */
function groupChanges(rows: Change[]): ChangeGroup[] {
  const groups = new Map<string, ChangeGroup>();
  for (const c of rows) {
    const act = c.evidence === "ACT" && !!safeExternalUrl(c.sourceUrl);
    const key = `${c.date}|${act ? c.sourceUrl : "sans-acte"}`;
    const group = groups.get(key) ?? { key, date: c.date, act, changes: [] };
    group.changes.push(c);
    groups.set(key, group);
  }
  return [...groups.values()];
}

const CHANGE_LABEL: Record<Change["kind"], string> = {
  formation: "Formation",
  entry: "Entrée",
  exit: "Sortie",
  titleChange: "Changement de fonction",
  resignation: "Démission",
  transition: "Transition à clarifier",
};

const ENTRY_LABEL: Record<EntryKind, string> = {
  entry: "Entrée",
  interim: "Intérim",
  newFunction: "Nouvelle fonction",
};

function changeLabel(
  change: Change,
  byId: Map<string, GovernmentEpisode>,
  people: Record<string, PersonCard>
): string {
  const ep = change.kind === "entry" ? byId.get(change.membershipIds[0] ?? "") : undefined;
  // A hidden person's line stays generic: the label would give away the nature of the function.
  if (!ep || people[ep.politicianId]?.visibility === "hidden") return CHANGE_LABEL[change.kind];
  return ENTRY_LABEL[entryKind(ep, [...byId.values()])];
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} et ${names.at(-1)}`;
}

function describeChange(
  change: Change,
  gov: PublishedGovernment,
  byId: Map<string, GovernmentEpisode>,
  people: Record<string, PersonCard>
): string {
  const eps = change.membershipIds
    .map((id) => byId.get(id))
    .filter((e): e is GovernmentEpisode => e !== undefined);
  const visibleName = (ep: GovernmentEpisode) => {
    const p = people[ep.politicianId];
    return p && p.visibility !== "hidden" ? p.fullName : null;
  };
  const names = [...new Set(eps.map(visibleName).filter((n): n is string => n !== null))];
  // A line about a hidden person must not give away the function title either.
  const concernsHidden = eps.some((ep) => people[ep.politicianId]?.visibility === "hidden");
  if (concernsHidden && ["entry", "exit", "titleChange"].includes(change.kind)) {
    return "Changement non détaillé.";
  }

  switch (change.kind) {
    case "formation":
      return gov.formedAt && gov.formedAt !== gov.primeMinisterAppointedAt
        ? `Nomination du Premier ministre le ${formatDay(gov.primeMinisterAppointedAt)}, de l'équipe le ${formatDay(change.date)}.`
        : "Nomination de l'équipe gouvernementale.";
    case "entry": {
      const ep = eps[0];
      if (!ep) return "Entrée au gouvernement.";
      const title = displayTitle(ep.title);
      switch (entryKind(ep, [...byId.values()])) {
        case "interim":
          return names[0] ? `${names[0]} assure un intérim : ${title}.` : `Intérim : ${title}.`;
        case "newFunction":
          return names[0]
            ? `${names[0]} prend une nouvelle fonction : ${title}.`
            : `Nouvelle fonction : ${title}.`;
        case "entry":
          return names[0]
            ? `${names[0]} entre au gouvernement : ${title}.`
            : `Entrée au gouvernement : ${title}.`;
      }
    }
    case "exit": {
      const ep = eps[0];
      if (!ep) return "Sortie du gouvernement.";
      return names[0]
        ? `${names[0]} quitte la fonction : ${displayTitle(ep.title)}.`
        : `Fin de la fonction : ${displayTitle(ep.title)}.`;
    }
    case "titleChange": {
      const [before, after] = eps;
      if (!before || !after) return "Changement d'intitulé.";
      const who = names[0] ? `${names[0]} : ` : "";
      return `${who}« ${displayTitle(before.title)} » devient « ${displayTitle(after.title)} ».`;
    }
    case "transition":
      return `Changements du même jour qu'aucun acte ne relie${names.length ? ` (${joinNames(names)})` : ""}. L'ordre n'est pas établi par les sources : ils sont signalés sans heure ni simultanéité supposées.`;
    case "resignation":
      return gov.currentAffairsAttested
        ? "Démission du gouvernement, chargé ensuite des affaires courantes (régime attesté par un acte)."
        : "Démission du gouvernement.";
  }
}

// --- Composition blocks -------------------------------------------------------

function previousTitle(ep: GovernmentEpisode, byId: Map<string, GovernmentEpisode>): string | null {
  const prev = ep.predecessorMembershipId ? byId.get(ep.predecessorMembershipId) : undefined;
  return prev && prev.politicianId === ep.politicianId && prev.title !== ep.title
    ? displayTitle(prev.title)
    : null;
}

function MemberGrid({
  groups,
  fn,
  returnUrl,
  returnLabel,
}: {
  groups: PersonGroup[];
  fn: (ep: GovernmentEpisode) => MemberCardFunction;
  returnUrl: string;
  returnLabel: string;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {groups.map((g) => (
        <GovernmentMemberCard
          key={g.person.id}
          person={g.person}
          functions={g.episodes.map((ep) => fn(ep))}
          startVerified={g.episodes.some((ep) => ep.startEvidence === "ACT")}
          returnUrl={returnUrl}
          returnLabel={returnLabel}
        />
      ))}
    </div>
  );
}

// --- Page -------------------------------------------------------------------

export default async function GovernmentPage({ params, searchParams }: PageProps) {
  if (!(await isFeatureEnabled("gouvernements"))) notFound();

  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const govs = await getPublishedGovernments();
  const index = govs.findIndex((g) => g.slug === slug);
  if (index === -1) notFound();
  const gov = govs[index]!;
  const prev = govs[index - 1];
  const next = govs[index + 1];

  // Only this government's functions: the composition rules, the changes and the participant
  // list never look at another government.
  const data = await getGovernmentEpisodesFor(gov.id);
  const own = data.episodes;
  const byId = new Map(own.map((e) => [e.membershipId, e]));
  const range = consultableRange(gov);
  const requested = parseCompositionDate(first(sp.date));
  const defaultDate = defaultCompositionDate(gov, own);
  const date = requested ?? defaultDate;

  // Every dated case goes through compositionAt; only a missing date needs a hand-built state.
  const result: CompositionResult = date
    ? compositionAt(gov, own, date)
    : { status: "not_established", reason: gov.formedAt ? "not_verified" : "no_formation_date" };

  const selfUrl = `${BASE}/${gov.slug}`;
  const returnUrl = requested ? `${selfUrl}?date=${requested}` : selfUrl;
  const returnLabel = date
    ? `Retour à la composition du ${gov.name} au ${formatDay(date)}`
    : `Retour au ${gov.name}`;

  const changes = documentedChanges(gov, own);
  const actsByUrl = new Map<string, ActRef>();
  for (const act of [
    ...own.flatMap((e) => [e.startAct, e.endAct, e.currentAffairsEndAct]),
    ...Object.values(gov.acts),
  ]) {
    if (act) actsByUrl.set(act.url, act);
  }
  // Resignation changes carry no URL in the pure layer: the government act completes them.
  const changeRows = changes
    .map((c) =>
      c.kind === "resignation" && !c.sourceUrl && gov.acts.resigned
        ? { ...c, sourceUrl: gov.acts.resigned.url }
        : c
    )
    .reverse();
  const changeGroups = groupChanges(changeRows);
  const recentChangeGroups = changeGroups.slice(0, MAX_CHANGE_GROUPS);
  const olderChangeGroups = changeGroups.slice(MAX_CHANGE_GROUPS);
  const olderChangeCount = olderChangeGroups.reduce((n, g) => n + g.changes.length, 0);

  // Shortcuts: formation, each documented change day, last documented composition.
  const shortcuts: { date: string; label: string }[] = [];
  if (range) {
    shortcuts.push({ date: range.from, label: "Formation" });
    const days = new Map<string, Set<Change["kind"]>>();
    for (const c of changes) {
      if (c.date <= range.from || c.date >= range.to || c.date === defaultDate) continue;
      days.set(c.date, (days.get(c.date) ?? new Set()).add(c.kind));
    }
    for (const [day, kinds] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
      shortcuts.push({
        date: day,
        label: kinds.has("transition")
          ? "Transition"
          : kinds.has("resignation") && kinds.size === 1
            ? "Démission"
            : "Changement",
      });
    }
    if (defaultDate && defaultDate !== range.from) {
      shortcuts.push({ date: defaultDate, label: "Dernière composition documentée" });
    }
    // On endedAt the successor team is appointed: the last caretaker day is the day before.
    const lastDay =
      lastCaretakerDay(gov, { endKind: "COLLECTIVE_RESIGNATION", currentAffairsEndedAt: null }) ??
      range.to;
    if (lastDay !== range.from && lastDay !== defaultDate) {
      shortcuts.push({
        date: lastDay,
        label: lastDayShortcutLabel(gov),
      });
    }
  }

  // Formation plus the five latest dates; the full list stays one click away. It opens by
  // itself when the date shown is one of the folded ones.
  const foldShortcuts = shortcuts.length > MAX_SHORTCUTS;
  const visibleShortcuts = foldShortcuts
    ? [shortcuts[0]!, ...shortcuts.slice(-(MAX_SHORTCUTS - 1))]
    : shortcuts;
  const activeVisible =
    !date ||
    !shortcuts.some((s) => s.date === date) ||
    visibleShortcuts.some((s) => s.date === date);

  // A partial composition is explained next to its badge, not only in the sources at the end.
  const noteInHeader = gov.completeness === "PARTIAL" && !!gov.coverageNote;
  const ok = result.status === "ok" ? result : null;
  const partial = isPartial(gov);
  const establishedEpisodes = ok
    ? [...ok.byCategory.established, ...ok.byCategory.currentAffairs]
    : [];
  const currentAffairsIds = new Set(ok?.byCategory.currentAffairs.map((e) => e.membershipId));
  const establishedVisible = groupVisible(establishedEpisodes, byId, data.people);
  const transitionGroups = ok ? groupVisible(ok.byCategory.transition, byId, data.people) : [];
  const undocumentedGroups = ok ? groupVisible(ok.byCategory.undocumented, byId, data.people) : [];
  const dayShortcuts =
    ok && range && ok.byCategory.transition.length > 0
      ? [
          { date: addDays(ok.date, -1), label: "Veille" },
          { date: addDays(ok.date, 1), label: "Lendemain" },
        ].filter((s) => s.date >= range.from && s.date <= range.to)
      : [];

  const participants = groupVisible(own, byId, data.people).sort(
    (a, b) =>
      (a.episodes[0]?.start ?? "").localeCompare(b.episodes[0]?.start ?? "") ||
      a.person.lastName.localeCompare(b.person.lastName, "fr")
  );
  const shownParticipants = participants.slice(0, 10);
  const moreParticipants = participants.slice(10);

  const presidency = presidencyOfGovernment(gov);
  const pmPerson = Object.values(data.people).find((p) => p.slug === gov.primeMinister.slug);
  const pmLinked = pmPerson?.visibility === "published";

  const sourceActs = [
    gov.acts.primeMinisterAppointed,
    gov.acts.formed,
    gov.acts.resigned,
    gov.acts.currentAffairs,
    gov.acts.ended,
  ].filter((a, i, all): a is ActRef => a !== null && all.findIndex((b) => b?.url === a.url) === i);

  const composedFn =
    (category: "established" | "transition" | "undocumented") =>
    (ep: GovernmentEpisode): MemberCardFunction => {
      if (category === "established") {
        const previous = previousTitle(ep, byId);
        return {
          key: ep.membershipId,
          title: displayTitle(ep.title),
          detail: `${appointedOn(ep.start, ep.startEvidence)}${previous ? ` · intitulé précédent : ${previous}` : ""}`,
          badge: currentAffairsIds.has(ep.membershipId) ? (
            <StatusBadge tone="neutral">Affaires courantes</StatusBadge>
          ) : undefined,
        };
      }
      return {
        key: ep.membershipId,
        title: displayTitle(ep.title),
        detail: episodeDates(ep, gov),
        badge:
          category === "transition" ? (
            <StatusBadge tone="warning">
              Transition le {formatDay(ok!.date)} : ordre non établi
            </StatusBadge>
          ) : (
            <StatusBadge tone="warning">Période à préciser</StatusBadge>
          ),
      };
    };

  // Only published profiles: a pending person has no page to point to.
  const memberProfiles = participants
    .filter((g) => g.person.visibility === "published")
    .map((g) => ({ name: g.person.fullName, url: `${SITE_URL}/politiques/${g.person.slug}` }));

  return (
    <>
      {memberProfiles.length > 0 && (
        <ItemListJsonLd
          name={`Membres du ${gov.name} ayant une fiche publiée sur Poligraph`}
          url={`${SITE_URL}${selfUrl}`}
          items={memberProfiles}
        />
      )}
      <PolitiquesLocalNav current="gouvernements" />
      <ReturnScrollRestorer />
      {/* Outside the padded container: Breadcrumb brings its own, nesting doubled the indent. */}
      <Breadcrumb
        items={[
          { label: "Politiques", href: "/politiques" },
          { label: "Gouvernements", href: BASE },
          { label: gov.name, href: selfUrl },
        ]}
      />
      <div className="container mx-auto flex flex-col gap-6 px-4 pb-10 pt-4">
        <header className="flex flex-col gap-3">
          <h1 className="text-balance font-display text-3xl font-extrabold tracking-tight md:text-4xl">
            {gov.name}
          </h1>
          {presidency && (
            <p className="text-sm">
              <Link
                href={`${BASE}#presidence-${presidency.slug}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
              >
                {presidency.heading}
              </Link>
            </p>
          )}
          <p className="text-sm">
            {gov.primeMinister.gender === "F" ? "Première ministre" : "Premier ministre"} :{" "}
            {pmLinked ? (
              <RememberReturn
                targetSlug={gov.primeMinister.slug}
                returnUrl={returnUrl}
                label={returnLabel}
                className="-my-3 inline-block py-3 font-bold text-primary underline-offset-4 hover:underline"
              >
                {gov.primeMinister.fullName}
              </RememberReturn>
            ) : (
              <strong>{gov.primeMinister.fullName}</strong>
            )}
          </p>
          <p className="text-[13px] text-muted-foreground">{governmentDatesLine(gov)}</p>
          <div className="flex flex-wrap gap-2">
            <GovernmentBadges gov={gov} detail />
            {range && (
              <StatusBadge tone="neutral">
                Période consultable : du {formatDay(range.from)} au {formatDay(range.to)}
              </StatusBadge>
            )}
          </div>
          {noteInHeader && (
            <p className="text-[13px] leading-snug text-muted-foreground">{gov.coverageNote}</p>
          )}
          {gov.acts.formed && (
            <p className="flex items-start gap-1.5 text-[11.5px] leading-snug text-muted-foreground">
              <FileText className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span>
                Source de référence : <ActLink act={gov.acts.formed} />,{" "}
                {actDetails(gov.acts.formed)}
              </span>
            </p>
          )}
        </header>

        <nav aria-label="Sur cette page">
          <ul className="flex flex-wrap gap-2">
            {[
              ["#composition", "Composition"],
              ["#changements", "Changements"],
              ["#participants", "Tous les participants"],
              ["#sources", "Sources"],
            ].map(([href, label]) => (
              <li key={href}>
                <a
                  href={href}
                  className="inline-flex min-h-11 items-center rounded-full border bg-card px-4 text-sm font-medium hover:bg-muted"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        {(prev || next) && (
          <nav
            aria-label="Gouvernements précédent et suivant"
            className="flex flex-wrap justify-between gap-3 text-sm font-bold text-primary"
          >
            {prev ? (
              <Link
                href={`${BASE}/${prev.slug}`}
                className="inline-flex min-h-11 items-center gap-1.5 py-1 underline-offset-4 hover:underline"
              >
                <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
                <span className="flex flex-col">
                  <span className="text-xs font-normal text-muted-foreground">Précédent</span>{" "}
                  {prev.name}
                </span>
              </Link>
            ) : (
              <span />
            )}
            {next && (
              <Link
                href={`${BASE}/${next.slug}`}
                className="ml-auto inline-flex min-h-11 items-center gap-1.5 py-1 text-right underline-offset-4 hover:underline"
              >
                <span className="flex flex-col">
                  <span className="text-xs font-normal text-muted-foreground">Suivant</span>{" "}
                  {next.name}
                </span>
                <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
              </Link>
            )}
          </nav>
        )}

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="flex min-w-0 flex-col gap-8">
            <section
              id="composition"
              aria-labelledby="composition-title"
              className="flex flex-col gap-5"
            >
              <h2 id="composition-title" className="sr-only">
                Composition
              </h2>
              <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5">
                {range && date ? (
                  <CompositionDatePicker
                    action={selfUrl}
                    date={date}
                    min={range.from}
                    max={range.to}
                    label={
                      date === defaultDate
                        ? "Dernière composition documentée, au"
                        : "Composition au"
                    }
                  />
                ) : (
                  <p className="font-display text-[17px] font-bold">Composition</p>
                )}
                {(visibleShortcuts.length > 0 || dayShortcuts.length > 0) && (
                  <div
                    role="group"
                    aria-label="Raccourcis : formation et derniers changements documentés"
                    className="flex flex-wrap gap-2"
                  >
                    {[...visibleShortcuts, ...dayShortcuts].map((s) => (
                      <ShortcutLink
                        key={`${s.label}-${s.date}`}
                        shortcut={s}
                        href={selfUrl}
                        active={s.date === date}
                      />
                    ))}
                  </div>
                )}
                {foldShortcuts && (
                  <details className="group" open={!activeVisible || undefined}>
                    <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 text-sm font-bold text-primary [&::-webkit-details-marker]:hidden">
                      <ChevronRight
                        className="size-4 shrink-0 transition-transform group-open:rotate-90"
                        aria-hidden="true"
                      />
                      Toutes les dates ({shortcuts.length})
                    </summary>
                    <div
                      role="group"
                      aria-label="Toutes les dates documentées"
                      className="mt-2 flex flex-wrap gap-2"
                    >
                      {shortcuts.map((s) => (
                        <ShortcutLink
                          key={`${s.label}-${s.date}`}
                          shortcut={s}
                          href={selfUrl}
                          active={s.date === date}
                        />
                      ))}
                    </div>
                  </details>
                )}
                {range && date === range.to && (
                  <p className="text-[13px] text-muted-foreground">
                    {gov.endedAt === null
                      ? "Cette date est la dernière couverte par la documentation ; elle ne décrit pas forcément l'état présent. Les membres partis avant cette date figurent dans « Tous les participants »."
                      : "Dernière date couverte. Les membres partis avant cette date figurent dans « Tous les participants »."}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 border-t pt-4">
                  <CopyLinkButton />
                  {date && (
                    <Button asChild variant="outline" className="min-h-11">
                      <a href={`/api/export/gouvernements/${gov.slug}?date=${date}`}>
                        <Download aria-hidden="true" />
                        Exporter cette composition
                      </a>
                    </Button>
                  )}
                </div>
              </div>

              {result.status === "out_of_range" && date && (
                <OutOfRangeState
                  govName={gov.name}
                  date={date}
                  range={result.range}
                  baseHref={selfUrl}
                />
              )}
              {result.status === "not_established" && (
                <NotEstablishedState
                  reason={result.reason}
                  date={date}
                  formedAt={gov.formedAt}
                  baseHref={selfUrl}
                />
              )}

              {ok && (
                <>
                  {ok.caretaker && (
                    <div
                      role="note"
                      className="rounded-2xl border border-warning-border bg-warning px-4 py-3 text-sm text-warning-foreground"
                    >
                      <strong>Gouvernement démissionnaire chargé des affaires courantes</strong>
                      {gov.resignedAt ? ` (démission le ${formatDay(gov.resignedAt)}).` : "."}
                    </div>
                  )}
                  {establishedVisible.length === 0 ? (
                    transitionGroups.length === 0 && undocumentedGroups.length === 0 ? (
                      <>
                        <p>
                          <span className="font-display text-[22px] font-extrabold">
                            {partial ? "au moins " : ""}0 personne présente
                          </span>{" "}
                          <span className="text-sm text-muted-foreground">
                            de façon établie au {formatDay(ok.date)}
                          </span>
                        </p>
                        <EstablishedAbsenceState date={ok.date} partial={partial} />
                      </>
                    ) : (
                      <NoEstablishedPresenceLine date={ok.date} />
                    )
                  ) : (
                    <p>
                      <span className="font-display text-[22px] font-extrabold">
                        {partial ? "au moins " : ""}
                        {plural(
                          establishedVisible.length,
                          "personne présente",
                          "personnes présentes"
                        )}
                      </span>{" "}
                      <span className="text-sm text-muted-foreground">
                        de façon établie au {formatDay(ok.date)}
                      </span>
                    </p>
                  )}

                  {FUNCTION_ORDER.map((type) => {
                    const groups = groupVisible(
                      establishedEpisodes.filter((e) => e.type === type),
                      byId,
                      data.people
                    );
                    if (groups.length === 0) return null;
                    return (
                      <section
                        key={type}
                        aria-labelledby={`rang-${type}`}
                        className="flex flex-col gap-3"
                      >
                        <h3 id={`rang-${type}`} className="font-display text-[17px] font-bold">
                          {FUNCTION_SECTION_LABEL[type]}{" "}
                          <span className="text-[13px] font-normal text-muted-foreground">
                            {personsLabel(groups.length)}
                          </span>
                        </h3>
                        <MemberGrid
                          groups={groups}
                          fn={composedFn("established")}
                          returnUrl={returnUrl}
                          returnLabel={returnLabel}
                        />
                      </section>
                    );
                  })}

                  {transitionGroups.length > 0 && (
                    <section
                      aria-labelledby="bloc-transition"
                      className="flex flex-col gap-3 rounded-2xl border border-dashed p-4"
                    >
                      <h3 id="bloc-transition" className="font-display text-[17px] font-bold">
                        Transition du {formatDay(ok.date)}{" "}
                        <span className="text-[13px] font-normal text-muted-foreground">
                          {plural(
                            transitionGroups.length,
                            "personne concernée",
                            "personnes concernées"
                          )}
                        </span>
                      </h3>
                      <p className="text-[13px] text-muted-foreground">
                        Une sortie et une entrée datent de ce jour sans qu&apos;un acte ne les
                        relie. L&apos;ordre n&apos;est pas établi : ces personnes ne comptent pas
                        dans l&apos;effectif établi.
                      </p>
                      <MemberGrid
                        groups={transitionGroups}
                        fn={composedFn("transition")}
                        returnUrl={returnUrl}
                        returnLabel={returnLabel}
                      />
                    </section>
                  )}

                  {undocumentedGroups.length > 0 && (
                    <section
                      aria-labelledby="bloc-a-preciser"
                      className="flex flex-col gap-3 rounded-2xl border border-dashed p-4"
                    >
                      <h3 id="bloc-a-preciser" className="font-display text-[17px] font-bold">
                        Période à préciser{" "}
                        <span className="text-[13px] font-normal text-muted-foreground">
                          {personsLabel(undocumentedGroups.length)}
                        </span>
                      </h3>
                      <p className="text-[13px] text-muted-foreground">
                        Présence ni établie ni exclue au {formatDay(ok.date)} : fin de fonction non
                        documentée ou date estimée. Ces personnes ne comptent pas dans
                        l&apos;effectif établi.
                      </p>
                      <MemberGrid
                        groups={undocumentedGroups}
                        fn={composedFn("undocumented")}
                        returnUrl={returnUrl}
                        returnLabel={returnLabel}
                      />
                    </section>
                  )}
                </>
              )}
            </section>

            <section
              id="changements"
              aria-labelledby="changements-title"
              className="flex flex-col gap-3"
            >
              <h2 id="changements-title" className="font-display text-xl font-bold">
                Changements documentés
              </h2>
              {changeRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun changement documenté.</p>
              ) : (
                <div className="rounded-2xl border bg-card">
                  <ChangeGroupList
                    groups={recentChangeGroups}
                    render={(c) => describeChange(c, gov, byId, data.people)}
                    label={(c) => changeLabel(c, byId, data.people)}
                    acts={actsByUrl}
                  />
                  {olderChangeGroups.length > 0 && (
                    <details className="group border-t">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 px-4 text-sm font-bold text-primary [&::-webkit-details-marker]:hidden">
                        <ChevronRight
                          className="size-4 shrink-0 transition-transform group-open:rotate-90"
                          aria-hidden="true"
                        />
                        Changements plus anciens ({olderChangeCount})
                      </summary>
                      <ChangeGroupList
                        groups={olderChangeGroups}
                        render={(c) => describeChange(c, gov, byId, data.people)}
                        label={(c) => changeLabel(c, byId, data.people)}
                        acts={actsByUrl}
                        className="border-t"
                      />
                    </details>
                  )}
                </div>
              )}
            </section>

            <section
              id="participants"
              aria-labelledby="participants-title"
              className="flex flex-col gap-3"
            >
              <h2 id="participants-title" className="font-display text-xl font-bold">
                Tous les participants
              </h2>
              <p className="text-sm text-muted-foreground">
                {partial
                  ? `Au moins ${plural(participants.length, "personne documentée a", "personnes documentées ont")} participé à ce gouvernement, y compris celles parties avant la date choisie.`
                  : `${plural(participants.length, "personne a", "personnes ont")} participé à ce gouvernement, y compris celles parties avant la date choisie.`}
              </p>
              {participants.length > 0 && (
                <Link
                  href={`${BASE}/membres?gouvernement=${encodeURIComponent(gov.slug)}`}
                  className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-bold text-primary underline-offset-4 hover:underline"
                >
                  Membres de ce gouvernement
                  <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                </Link>
              )}
              {participants.length > 0 && (
                <div className="rounded-2xl border bg-card">
                  <ParticipantList
                    gov={gov}
                    groups={shownParticipants}
                    returnUrl={returnUrl}
                    returnLabel={returnLabel}
                  />
                  {moreParticipants.length > 0 && (
                    <details className="group border-t">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 px-4 text-sm font-bold text-primary [&::-webkit-details-marker]:hidden">
                        <ChevronRight
                          className="size-4 shrink-0 transition-transform group-open:rotate-90"
                          aria-hidden="true"
                        />
                        Afficher les{" "}
                        {plural(moreParticipants.length, "autre personne", "autres personnes")}
                      </summary>
                      <ParticipantList
                        gov={gov}
                        groups={moreParticipants}
                        returnUrl={returnUrl}
                        returnLabel={returnLabel}
                      />
                    </details>
                  )}
                </div>
              )}
            </section>
          </div>

          <aside
            id="sources"
            aria-label="Sources et méthode"
            className="h-fit rounded-2xl border bg-card p-4 text-[13px] lg:sticky lg:top-4"
          >
            <h2 className="font-display text-base font-bold">Sources</h2>
            <ul className="mt-2 list-disc space-y-2 pl-5">
              {sourceActs.map((act) => (
                <li key={act.url}>
                  <ActLink act={act} className="inline-flex min-h-11 items-center" /> :{" "}
                  {actDetails(act)}.
                </li>
              ))}
              {gov.compositionVerifiedAt && (
                <li>
                  Composition vérifiée au {formatDay(gov.compositionVerifiedAt)}
                  {safeExternalUrl(gov.compositionVerifiedSourceUrl) ? (
                    <>
                      {" "}
                      d&apos;après{" "}
                      <a
                        href={safeExternalUrl(gov.compositionVerifiedSourceUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center text-primary underline-offset-4 hover:underline"
                      >
                        la source officielle
                      </a>
                    </>
                  ) : null}
                  .
                </li>
              )}
              <li>
                Les nominations et cessations de chaque fonction citent leur acte dans « Changements
                documentés ».
              </li>
              <li>
                Parti politique non affiché : l&apos;affiliation à la date n&apos;est pas établie.
              </li>
              {gov.coverageNote && !noteInHeader && <li>{gov.coverageNote}</li>}
            </ul>
            <details className="group mt-3">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 font-bold [&::-webkit-details-marker]:hidden">
                <ChevronRight
                  className="size-4 shrink-0 transition-transform group-open:rotate-90"
                  aria-hidden="true"
                />
                Méthode et conventions de dates
              </summary>
              <div className="space-y-2 text-muted-foreground">
                <p>
                  Date retenue d&apos;un fait : la date de signature de l&apos;acte, sauf si
                  l&apos;acte fixe une date d&apos;effet différente. La date de publication au
                  Journal officiel figure dans la source ; elle ne sert pas au calcul.
                </p>
                <p>
                  Composition à une date : PoliGraph affiche la « composition après les changements
                  du jour » lorsque l&apos;acte établit le remplacement ou l&apos;ordre des
                  changements. Une sortie et une entrée du même jour qu&apos;aucun acte ne relie
                  sont signalées dans « Transition », sans heure supposée, et ne comptent pas dans
                  l&apos;effectif établi.
                </p>
                <p>
                  Une fonction dont la fin n&apos;est pas documentée au-delà de la dernière
                  vérification figure dans « Période à préciser » : elle n&apos;est jamais présentée
                  comme en cours.
                </p>
                <p>
                  Une date déduite sans acte (des fonctions connues, d&apos;un décès ou d&apos;un
                  remplacement) est signalée comme estimée.
                </p>
              </div>
            </details>
            {gov.compositionCheckedAt && (
              <p className="mt-3 text-[11.5px] text-muted-foreground">
                Dernière vérification : {formatDay(gov.compositionCheckedAt)}
              </p>
            )}
          </aside>
        </div>
      </div>
    </>
  );
}

function ChangeGroupList({
  groups,
  label,
  render,
  acts,
  className,
}: {
  groups: ChangeGroup[];
  label: (c: Change) => string;
  render: (c: Change) => string;
  acts: Map<string, ActRef>;
  className?: string;
}) {
  return (
    <ul className={`divide-y ${className ?? ""}`}>
      {groups.map((g) => (
        <li key={g.key} className="p-4">
          <p className="text-[13px] font-bold">{formatDay(g.date)}</p>
          {g.act && (
            <p className="mt-0.5 flex items-start gap-1.5 text-xs text-muted-foreground">
              <FileText className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span>
                <ChangeSource change={g.changes[0]!} acts={acts} />
              </span>
            </p>
          )}
          <ul className="mt-2 space-y-2 text-sm">
            {g.changes.map((c) => (
              <li key={`${c.kind}-${c.membershipIds.join(",")}`}>
                <strong>{label(c)}</strong> · {render(c)}
                {!g.act && (c.evidence === "DATASET" || c.evidence === "DERIVED") && (
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    <ChangeSource change={c} acts={acts} />
                  </span>
                )}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function ShortcutLink({
  shortcut,
  href,
  active,
}: {
  shortcut: { date: string; label: string };
  href: string;
  active: boolean;
}) {
  return (
    <Link
      href={`${href}?date=${shortcut.date}`}
      aria-current={active ? "true" : undefined}
      className={
        active
          ? "inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground"
          : "inline-flex min-h-11 items-center rounded-full border bg-card px-4 text-sm hover:bg-muted"
      }
    >
      {formatDay(shortcut.date)} · {shortcut.label}
    </Link>
  );
}

function ParticipantList({
  groups,
  gov,
  returnUrl,
  returnLabel,
}: {
  groups: PersonGroup[];
  gov: PublishedGovernment;
  returnUrl: string;
  returnLabel: string;
}) {
  return (
    <ul className="divide-y">
      {groups.map(({ person, episodes }) => (
        <li
          key={person.id}
          className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:justify-between sm:gap-4"
        >
          <span>
            {person.visibility === "published" ? (
              <RememberReturn
                targetSlug={person.slug}
                returnUrl={returnUrl}
                label={returnLabel}
                className="-my-3 inline-block py-3 font-bold text-primary underline-offset-4 hover:underline"
              >
                {person.fullName}
              </RememberReturn>
            ) : (
              <>
                <strong>{person.fullName}</strong>
                <Lifespan person={person} />
              </>
            )}{" "}
            · {episodes.map((e) => displayTitle(e.title)).join(" ; ")}
          </span>
          <span className="text-[13px] text-muted-foreground sm:text-right">
            {episodes.map((e) => episodeDates(e, gov)).join(" ; ")}
          </span>
        </li>
      ))}
    </ul>
  );
}
