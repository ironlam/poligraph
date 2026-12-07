import { ActionLink } from "@/components/ui/ActionLink";
import { ThemeIcon } from "@/components/ui/ThemeIcon";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import {
  CHAMBER_SHORT_LABELS,
  MEASURE_SOURCE_KIND_LABELS,
  SOURCE_TIER_LABELS,
  THEME_ACCENT_BAR,
  THEME_CATEGORY_LABELS,
  VOTE_RELATION_BASIS_LABELS,
} from "@/config/labels";
import { QualifiedEmptyCell } from "@/components/measures/QualifiedEmptyCell";
import { VoteRelationBadge } from "@/components/measures/VoteRelationBadge";
import type { ThemeCategory } from "@/generated/prisma";
import type { PublicMeasure } from "@/lib/data/measures";
import type { PublicVoteReference } from "@/lib/measures/vote-links";
import type { SubjectCandidateEntry, SubjectPageData } from "@/lib/data/subject-page";
import { themeToSlug } from "@/lib/presidentielle/themes";
import { presidentialReaderGuidePath } from "@/lib/presidentielle/reader-guide-paths";
import { formatDate } from "@/lib/utils";
import { SubjectGate } from "./SubjectGate";
import { SubjectSidebar } from "./SubjectSidebar";

/**
 * A public subject page: for one theme, every publicly visible candidacy on one row, with what it
 * proposes and whether a close text was ever voted.
 *
 * Up to three measures per candidacy are quoted, the rest fold into a disclosure. The comparison
 * this page exists for happens between candidacies, not inside one.
 *
 * Candidates come in the alphabetical order the authority returns, split into three groups without
 * re-sorting (see `groupCandidates`). Below the publication gate the page renders an explicit closed
 * state.
 */

function composeVoteBasis(reference: PublicVoteReference): string {
  const parts: string[] = [];
  if (reference.scrutinId !== null) parts.push(`scrutin ${reference.scrutinId}`);
  if (reference.institutionScope.length > 0) {
    parts.push(
      reference.institutionScope.map((chamber) => CHAMBER_SHORT_LABELS[chamber]).join(", ")
    );
  }
  if (reference.legislatureScope.length > 0) {
    parts.push(`législature ${reference.legislatureScope.join(", ")}`);
  }
  parts.push(`vérifié le ${formatDate(reference.checkedAt)}`);
  return parts.join(" · ");
}

/**
 * Every source of a measure, primary first, on one compact line each.
 *
 * All of them and not just the first: a measure text without its evidence on screen asks the reader
 * to trust it, and the whole point is that they do not have to. The tier is named because the
 * 60 % primary-source threshold of the priorities page is computed from it, so a reader comparing
 * two candidacies needs to see which side of that line each source falls on.
 */
function MeasureSources({ sources }: { sources: PublicMeasure["sources"] }) {
  if (sources.length === 0) return null;
  const ordered = [...sources].sort(
    (a, b) => (a.tier === "PRIMARY" ? 0 : 1) - (b.tier === "PRIMARY" ? 0 : 1)
  );

  return (
    <ul
      aria-label="Sources de la mesure"
      className="space-y-0.5 text-xs leading-snug text-muted-foreground-strong"
    >
      {ordered.map((source) => (
        <li key={source.id}>
          <a
            href={source.url}
            className="rounded underline decoration-border underline-offset-2 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
            rel="nofollow noopener"
          >
            {MEASURE_SOURCE_KIND_LABELS[source.sourceKind]}
          </a>
          {" · "}
          {SOURCE_TIER_LABELS[source.tier]} · {formatDate(source.publishedAt)}
          {/* `page` is free text and editors put whole proposal titles in it, which makes it the
              longest run on the card and the least scanned. It moves to its own line so the part a
              reader actually scans, nature then niveau then date, stays one short line. Demoting it
              by colour instead was the obvious move and the wrong one: a lighter grey than
              --muted-foreground-strong drops 12 px text under 4,5:1, and this repo sets that floor
              itself. Position does the demotion, contrast stays where it was. */}
          {source.page !== null && <span className="block">{source.page}</span>}
        </li>
      ))}
    </ul>
  );
}

function WithdrawalLine({ withdrawal }: { withdrawal: NonNullable<PublicMeasure["withdrawal"]> }) {
  return (
    <p className="text-xs text-muted-foreground-strong">
      Mesure retirée le {formatDate(withdrawal.withdrawnAt)}
      {withdrawal.sourceUrl !== null && withdrawal.sourceLabel !== null && (
        <>
          {" · "}
          <a href={withdrawal.sourceUrl} className="underline" rel="nofollow noopener">
            {withdrawal.sourceLabel}
          </a>
        </>
      )}
    </p>
  );
}

/** The parliamentary comparison status belongs to the exact measure it qualifies. */
function MeasureVoteRelation({ entry }: { entry: SubjectCandidateEntry["measures"][number] }) {
  return (
    <VoteRelationBadge
      relation={entry.voteRelation}
      basisDetails={
        entry.voteReference !== null ? composeVoteBasis(entry.voteReference) : undefined
      }
    />
  );
}

/**
 * One quoted measure: its text, what qualifies it, its sources, and its withdrawal when there is one.
 *
 * Two measurements decide the layout here.
 *
 * `max-w-[64ch]` caps the line. The flexible column has no width of its own, so on a wide viewport
 * the arithmetic of the container (1536 at the 2xl stop, less the page padding, the sidebar, the
 * gutter, the identity column and the cell padding) left about 990 px for a single line of text:
 * roughly 120 to 130 characters where the readable band is 45 to 75. That is the defect a reader
 * feels as "hard to read" and it has nothing to do with the typeface. It is invisible on mobile,
 * which is how it survived.
 *
 * The spacing is uneven on purpose. Everything used to sit at `space-y-1.5`, so the sentence, its
 * qualifiers and its sources read as six equidistant blocks with nothing to group them. A wider gap
 * before the metadata and a tighter one inside it lets proximity do what it is for: one statement,
 * then the apparatus that backs it.
 */
function QuotedMeasure({
  entry,
  electionSlug,
  linked,
}: {
  entry: SubjectCandidateEntry["measures"][number];
  electionSlug: string;
  /**
   * Whether the measure has a public page. The measure page reads `PUBLIC_PRESIDENTIAL_MEASURE_WHERE`:
   * a withdrawn measure, or one of a candidacy without a fiche, answers 404 there, so it is quoted
   * as plain text and its evidence stays here.
   */
  linked: boolean;
}) {
  const quote = <>&laquo;&nbsp;{entry.measure.text}&nbsp;&raquo;</>;
  return (
    <div className="max-w-[64ch]">
      {linked ? (
        <Link
          href={`/elections/${electionSlug}/mesures/${entry.measure.slug}`}
          prefetch={false}
          className="rounded text-[0.9375rem] leading-[1.55] text-foreground underline decoration-border underline-offset-2 hover:text-primary hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          {quote}
        </Link>
      ) : (
        <p className="text-[0.9375rem] leading-[1.55] text-foreground">{quote}</p>
      )}
      <div className="mt-2.5 space-y-1">
        <MeasureVoteRelation entry={entry} />
        <MeasureSources sources={entry.measure.sources} />
        {entry.measure.withdrawal !== null && (
          <WithdrawalLine withdrawal={entry.measure.withdrawal} />
        )}
      </div>
    </div>
  );
}

/**
 * How many measures a row quotes on the subject page.
 *
 * The page compares candidacies, it does not list programmes. Quoting every measure made the page
 * grow with the corpus: 7,5 Mo of HTML for « Économie et budget » (805 measures) on 7 December
 * 2026, well past the 2 Mo Googlebot reads, so the end of the page was never indexed. Three per
 * candidacy keeps the page bounded by the number of candidacies, whatever each one publishes.
 * Every measure keeps its own page, and the full list per candidacy lives on its measures page.
 */
const QUOTED_MEASURE_LIMIT = 3;

type SubjectMeasureEntry = SubjectCandidateEntry["measures"][number];

const isDefended = (entry: SubjectMeasureEntry) => entry.measure.withdrawal === null;

/**
 * What a row shows, derived once from the full list of the candidacy on the theme.
 *
 * Defended measures come first, withdrawn ones after, each group in the authority's editorial order
 * (`createdAt`, the same rule for every candidacy). A withdrawn measure is still information, but
 * with three slots it should not hide what the candidacy defends today.
 *
 * `measuresPageHref` points at the candidacy's measures page filtered on the theme. That page answers
 * 404 for a candidacy without any primary-sourced measure, so the link is only built when one of the
 * measures read here proves the condition: no link to a page that may not exist.
 */
function splitCandidateMeasures(
  entry: SubjectCandidateEntry,
  theme: ThemeCategory,
  electionSlug: string
) {
  const defended = entry.measures.filter(isDefended);
  const withdrawn = entry.measures.filter((m) => !isDefended(m));
  const ordered = [...defended, ...withdrawn];
  const quoted = ordered.slice(0, QUOTED_MEASURE_LIMIT);
  const rest = ordered.slice(QUOTED_MEASURE_LIMIT);
  const slug = entry.candidate.politicianSlug;
  const hasPrimarySourcedMeasure = defended.some((m) =>
    m.measure.sources.some((source) => source.tier === "PRIMARY")
  );
  const measuresPageHref =
    slug !== null && hasPrimarySourcedMeasure
      ? `/elections/${electionSlug}/candidats/${slug}/mesures?theme=${themeToSlug(theme)}`
      : null;
  // The measures page lists defended measures only. Withdrawn ones past the quota, and everything
  // past the quota when there is no measures page, have no other public page (the measure page
  // answers 404 for them too), so they stay here, folded, with their evidence.
  const listedHere = measuresPageHref !== null ? rest.filter((m) => !isDefended(m)) : rest;
  const restDefended = rest.filter(isDefended).length;
  return { quoted, defendedCount: defended.length, restDefended, measuresPageHref, listedHere };
}

/** "Lire les 2 mesures retirées" when the list holds withdrawals only, which is the usual case. */
function foldedLabel(listed: SubjectMeasureEntry[]): string {
  const onlyWithdrawn = listed.every((m) => !isDefended(m));
  if (listed.length === 1) {
    return onlyWithdrawn ? "Lire la mesure retirée" : "Lire la dernière mesure sur ce thème";
  }
  return onlyWithdrawn
    ? `Lire les ${listed.length} mesures retirées`
    : `Lire les ${listed.length} autres mesures sur ce thème`;
}

/**
 * The proposal cell: up to three measures quoted with their evidence, then a way to the rest.
 *
 * The rest is a link to the candidacy's measures page on this theme, not a disclosure holding every
 * measure: a closed `<details>` still ships its whole content in the HTML and in the RSC payload,
 * which is exactly how the page reached several megabytes. Measures that have no other public
 * page (withdrawn, or a candidacy without a fiche) stay folded here with their evidence: the subject
 * page is the only place a reader can find them, and they are few. Every measure that has a page
 * of its own is also listed in the sitemap.
 */
function ProposalCell({
  entry,
  theme,
  electionSlug,
}: {
  entry: SubjectCandidateEntry;
  theme: ThemeCategory;
  electionSlug: string;
}) {
  if (entry.measures.length === 0) {
    return <QualifiedEmptyCell absence={{ kind: "no_measure_published", theme }} />;
  }
  const { quoted, defendedCount, restDefended, measuresPageHref, listedHere } =
    splitCandidateMeasures(entry, theme, electionSlug);
  // Same condition as the measures page: a defended measure of a candidacy that has a fiche.
  const hasOwnPage = (m: SubjectMeasureEntry) => isDefended(m) && measuresPageHref !== null;

  return (
    <div className="divide-y divide-border/70">
      {quoted.map((measure) => (
        <div key={measure.measure.id} className="py-3 first:pt-0 last:pb-0">
          <QuotedMeasure entry={measure} electionSlug={electionSlug} linked={hasOwnPage(measure)} />
        </div>
      ))}
      {measuresPageHref !== null && restDefended > 0 && (
        <div className="pt-1">
          <ActionLink href={measuresPageHref}>
            {`Voir les ${defendedCount} mesures de ${entry.candidate.candidateName} sur ce thème`}
          </ActionLink>
        </div>
      )}
      {listedHere.length > 0 && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded text-xs font-bold link-inline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 [&::-webkit-details-marker]:hidden">
            <ChevronRight
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
            />
            <span className="group-open:hidden">{foldedLabel(listedHere)}</span>
            <span className="hidden group-open:inline">
              {listedHere.length === 1
                ? "Replier cette mesure"
                : `Replier ces ${listedHere.length} mesures`}
            </span>
          </summary>
          <div className="divide-y divide-border/70">
            {listedHere.map((other) => (
              <div key={other.measure.id} className="py-3 last:pb-0">
                <QuotedMeasure
                  entry={other}
                  electionSlug={electionSlug}
                  linked={hasOwnPage(other)}
                />
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function CandidateIdentity({ entry }: { entry: SubjectCandidateEntry }) {
  const { candidate, measures } = entry;
  // Currently defended, not "ever published". `measures` includes withdrawals so the proposal cell
  // can show them with their withdrawal line; this count says what the candidacy still stands on.
  const defended = measures.filter((m) => m.measure.withdrawal === null).length;
  return (
    <span className="flex items-start gap-2.5">
      {/* The colour code, and the neutral bar is a state of its own, not a failure: the accent is
          resolved by `resolveCandidateAccentColor`, which returns null rather than borrowing the
          colour of a party the candidacy is not filed under. Decorative (`aria-hidden`), because
          the party name is written on the line below: the colour never carries a fact alone. */}
      <span
        aria-hidden="true"
        data-accent={candidate.accentColor ?? "neutre"}
        className="mt-0.5 h-7 w-2 shrink-0 rounded-sm bg-border"
        style={candidate.accentColor !== null ? { backgroundColor: candidate.accentColor } : {}}
      />
      <span className="min-w-0" data-candidate-name={candidate.candidateName}>
        {candidate.politicianSlug !== null ? (
          <Link
            href={`/politiques/${candidate.politicianSlug}`}
            prefetch={false}
            className="text-sm font-bold hover:underline"
          >
            {candidate.candidateName}
          </Link>
        ) : (
          <span className="text-sm font-bold">{candidate.candidateName}</span>
        )}
        {/* The count is dropped when the candidacy has nothing at all, because the cell beside it
            already says "Aucune mesure publiée sur <thème>" and that sentence is the whole content
            of the row: saying it twice made the emptiest card the most repetitive one. It stays
            when measures exist but none is still defended, where "aucune mesure sur ce sujet" is
            not a repetition but the distinction between a withdrawn measure and no measure. */}
        <span className="mt-0.5 block text-xs font-normal text-muted-foreground-strong">
          {candidate.partyLabel}
          {candidate.partyLabel !== null && measures.length > 0 && " · "}
          {measures.length > 0 &&
            (defended === 0
              ? "aucune mesure sur ce thème"
              : `${defended} ${defended === 1 ? "mesure" : "mesures"} sur ce thème`)}
        </span>
      </span>
    </span>
  );
}

/**
 * Two columns, and what used to be the other two now travels with the measure.
 *
 * "A exercé sur ce sujet" is gone: linking a mandate to a subject needs a mapping the model does not
 * carry, so the cell held the same sentence on every row. It distinguished nothing and took 190px
 * from the only column with content, which at anything under a very wide viewport squeezed the
 * quoted measure down to one word per line. It comes back the day the mapping exists.
 *
 * "Déjà soumis au vote ?" is gone as a column: a row now quotes up to three measures with a vote
 * relation each. That relation is rendered under the sentence it qualifies, which is also where a
 * reader looks for it. The vote states keep their nine values and their badge, so they still start
 * varying the moment a scrutin is linked to a measure.
 */
const COLUMNS = [
  { title: "Candidat·e", hint: "Par nom de famille" },
  // Not "du programme": a measure with no `programEditionId` was taken from a speech, an interview
  // or an article, and the source line under each quote names which.
  {
    title: "Ce qu'il ou elle propose",
    hint: "Jusqu'à trois mesures citées, chacune avec sa source et sa relation aux votes",
  },
];

/**
 * The three groups of the page, each in the authority's alphabetical order (#1570).
 *
 * Sorting by surname alone put three empty cards on the first mobile screen of "Retraites". Moving
 * candidacies with a measure first answers the reader's question without ranking anyone: the
 * criterion is a fact shown on each row, and alphabetical order still applies inside each group.
 *
 * "Has a measure" means a measure still defended, the same predicate as
 * `candidaciesWithVerifiedMeasure`: a candidacy whose every measure was withdrawn goes with the
 * candidacies without one, its withdrawn measures still shown. A RETIRE candidacy goes to its own
 * group whatever it published, because it is no longer in the race. A null status is not a
 * withdrawal and stays with the active ones.
 */
function groupCandidates(candidates: SubjectCandidateEntry[]) {
  const defends = (entry: SubjectCandidateEntry) =>
    entry.measures.some((m) => m.measure.withdrawal === null);
  const active = candidates.filter((entry) => entry.candidate.status !== "RETIRE");
  return {
    withMeasure: active.filter(defends),
    withoutMeasure: active.filter((entry) => !defends(entry)),
    retired: candidates.filter((entry) => entry.candidate.status === "RETIRE"),
  };
}

export function SubjectComparison({
  data,
  parliamentBridge = null,
}: {
  data: SubjectPageData;
  /** Thematic door to the parliamentary sections, built by the page (it reads the database). */
  parliamentBridge?: ReactNode;
}) {
  const themeLabel = THEME_CATEGORY_LABELS[data.theme];
  const groups = groupCandidates(data.candidates);
  // The rows of the table, not `candidaciesWithVerifiedMeasure`: the authority's count also holds a
  // withdrawn candidacy that kept a defended measure, and the gate needs it that way, but a reader
  // compares this number with the table right below it. Same predicate otherwise (a candidacy whose
  // every measure was withdrawn does not count). `totalMeasuresOnTheme` stays the theme-wide count
  // the sidebar shows, so the header states the two numbers in separate sentences instead of
  // claiming the measures are "réparties entre" the active candidacies.
  const documented = groups.withMeasure.length;

  return (
    <div className="grid gap-6 lg:grid-cols-[248px_1fr] lg:gap-8">
      <SubjectSidebar themes={data.siblingThemes} current={data.theme} />

      <div className="min-w-0 space-y-6">
        <header className="space-y-3">
          <span
            className={`inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs font-bold`}
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${THEME_ACCENT_BAR[data.theme]}`}
            />
            <ThemeIcon theme={data.theme} className="h-3.5 w-3.5 text-primary" />
            {themeLabel}
          </span>
          <h1 className="font-display text-3xl font-extrabold leading-tight tracking-tight md:text-4xl">
            {themeLabel} : comparer les mesures pour 2027
          </h1>
          <p className="max-w-3xl text-sm text-muted-foreground md:text-base">
            {data.totalMeasuresOnTheme}{" "}
            {data.totalMeasuresOnTheme === 1 ? "mesure documentée" : "mesures documentées"} sur ce
            thème. {documented}{" "}
            {documented === 1
              ? "candidature en cours en porte au moins une."
              : "candidatures en cours en portent au moins une."}{" "}
            Candidatures avec au moins une mesure d&apos;abord, par nom de famille, puis les autres.
            Les candidatures retirées sont regroupées en bas de page.
          </p>
          {data.publishable && (
            <ActionLink
              href={`/elections/${data.electionSlug}/comparer?theme=${themeToSlug(data.theme)}`}
            >
              Choisir deux candidats à comparer
            </ActionLink>
          )}
        </header>

        {!data.publishable ? (
          <SubjectGate data={data} />
        ) : (
          <>
            {groups.withMeasure.length > 0 && (
              <ComparisonTable data={data} entries={groups.withMeasure} />
            )}
            {groups.withoutMeasure.length > 0 && (
              <FoldedCandidates
                group="sans-mesure"
                summary={`${groups.withoutMeasure.length} ${
                  groups.withoutMeasure.length === 1 ? "candidature" : "candidatures"
                } sans mesure en cours sur ce thème`}
                entries={groups.withoutMeasure}
                data={data}
              />
            )}
            {groups.retired.length > 0 && (
              <FoldedCandidates
                group="retirees"
                summary={`${groups.retired.length} ${
                  groups.retired.length === 1 ? "candidature retirée" : "candidatures retirées"
                }`}
                intro="Annoncées puis retirées. Leurs mesures sur ce thème restent consultables."
                entries={groups.retired}
                data={data}
              />
            )}
            <ReaderGuideLinks guides={data.readerGuides} />
            {parliamentBridge}
            <MeasureMentionsGuide />
            <FooterCard documented={documented} total={data.totalMeasuresOnTheme} />
            <MethodCard />
            <PlannedSections />
          </>
        )}
      </div>
    </div>
  );
}

function ReaderGuideLinks({ guides }: { guides: SubjectPageData["readerGuides"] }) {
  if (guides.length === 0) return null;
  return (
    <section aria-labelledby="reader-guides-theme" className="rounded-xl border border-border p-5">
      <h2 id="reader-guides-theme" className="font-display text-lg font-bold">
        Repères pour comprendre ce thème
      </h2>
      <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
        Définitions sourcées des dispositifs et termes techniques présents dans ces mesures.
      </p>
      <ul className="mt-4 flex flex-wrap gap-2">
        {guides.map((guide) => (
          <li key={guide.slug}>
            <Link
              href={presidentialReaderGuidePath(guide.slug)}
              className="inline-flex min-h-11 items-center rounded-full border border-border px-4 py-2 text-sm font-bold hover:border-primary hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {guide.label} · {guide.measureCount}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * What this page will hold and does not yet.
 *
 * Announced rather than hidden, because both are planned and a reader who sees the gap named can
 * tell "not built" from "nothing to say". The wording states the content, not the schedule: neither
 * has a date, and promising one would be worse than promising nothing.
 */
function PlannedSections() {
  const planned = [
    {
      title: "Les leviers d'un président sur ce thème",
      body: "Ce qu'un président décide réellement ici, et ce qui relève du Parlement, des collectivités ou de l'Union européenne. À écrire thème par thème.",
    },
    {
      title: "Les votes sur le même objet qu'une mesure",
      body: "Les scrutins qui portent sur le même objet qu'une proposition, avec leur issue et leur date. Le bloc « Au Parlement » ci-dessus classe par thème seulement, le rapprochement mesure par mesure reste à construire.",
    },
    {
      title: "Les fonctions exercées sur ce thème",
      body: "Le ministère ou la commission qu'une candidature a occupé en rapport avec ce thème. Demande de relier les mandats aux thématiques, ce que la base ne fait pas encore.",
    },
  ];

  return (
    <section
      aria-labelledby="a-venir"
      className="rounded-xl border border-dashed border-border p-5"
    >
      <h2 id="a-venir" className="font-display text-base font-bold">
        Ce que cette page ne montre pas encore
      </h2>
      <dl className="mt-3 grid gap-4 sm:grid-cols-3">
        {planned.map((p) => (
          <div key={p.title}>
            <dt className="text-sm font-bold">{p.title}</dt>
            <dd className="mt-1 text-sm text-muted-foreground">{p.body}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * What the mentions under every measure mean, available after the results on demand.
 *
 * The mention is the state of a rapprochement we are still building, measure by measure: which
 * scrutins of the Assemblée nationale and the Sénat bear on the same object as a proposal. Nothing
 * on the page said that work existed, so "à vérifier" under a measure had no antecedent, and a
 * reader could take it for a reservation about the candidacy rather than about our own coverage.
 *
 * A native disclosure keeps this long explanation keyboard-operable without pushing the comparison
 * below the fold, especially on mobile.
 */
function MeasureMentionsGuide() {
  return (
    <details className="group rounded-xl border border-border bg-card">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-primary hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden="true"
          className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
        />
        Comprendre les mentions sous les mesures
      </summary>
      <div className="space-y-3 border-t border-border px-5 py-4 text-sm text-muted-foreground">
        <p>
          Nous rapprochons chaque mesure des scrutins de l&apos;Assemblée nationale et du Sénat sur
          le même objet. «&nbsp;{VOTE_RELATION_BASIS_LABELS.SEARCH_NOT_DONE}&nbsp;» signifie que ce
          rapprochement reste à faire. «&nbsp;{VOTE_RELATION_BASIS_LABELS.NO_VOTE_IN_SCOPE}&nbsp;»
          signifie que la recherche a été menée sans scrutin proche dans le périmètre indiqué.
        </p>
        <p>
          Les candidatures affichées ont un statut sourcé.{" "}
          <Link
            href="/elections/presidentielle-2027#candidatures"
            className="underline hover:text-foreground"
          >
            Voir les sources de candidature
          </Link>
        </p>
      </div>
    </details>
  );
}

/**
 * The candidacies that defend a measure, rendered once at every width.
 *
 * This used to be a `<table>` above lg and a list of cards below it, the same rows twice in the
 * HTML with one copy hidden by CSS. Both copies also travel in the RSC payload, so the doubling
 * cost four times the content, not two. One list of rows now: stacked on mobile, two columns from
 * lg, where a grid gives the same alignment the table gave. The column titles stay as a visual
 * header on wide screens only, where the columns exist.
 */
function ComparisonTable({
  data,
  entries,
}: {
  data: SubjectPageData;
  entries: SubjectCandidateEntry[];
}) {
  return (
    <div data-candidate-group="avec-mesure" className="rounded-xl border border-border bg-card">
      <div
        aria-hidden="true"
        className="hidden grid-cols-[200px_1fr] gap-x-6 border-b border-border bg-muted/50 px-4 py-3 lg:grid"
      >
        {COLUMNS.map((c) => (
          <span key={c.title}>
            <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {c.title}
            </span>
            <span className="mt-1 block text-[11px] leading-snug text-muted-foreground">
              {c.hint}
            </span>
          </span>
        ))}
      </div>
      <ul
        aria-label={`Ce que chaque candidature propose sur ${THEME_CATEGORY_LABELS[data.theme]}`}
        className="divide-y divide-border/60"
      >
        {entries.map((entry) => (
          <CandidateRow key={entry.candidate.id} entry={entry} data={data} />
        ))}
      </ul>
    </div>
  );
}

function CandidateRow({ entry, data }: { entry: SubjectCandidateEntry; data: SubjectPageData }) {
  return (
    <li
      data-candidate-row={entry.candidate.candidateName}
      className="grid gap-3 p-4 lg:grid-cols-[200px_1fr] lg:gap-x-6"
    >
      <CandidateIdentity entry={entry} />
      <div className="min-w-0">
        <ProposalCell entry={entry} theme={data.theme} electionSlug={data.electionSlug} />
      </div>
    </li>
  );
}

/**
 * A folded group of candidacies under the table: those without a defended measure, then the
 * withdrawn ones.
 *
 * Same rows as the list above, rendered once. Closed `<details>` keeps the content in the HTML,
 * readable by search engines and by find-in-page, without a line of JavaScript; each row is bounded
 * by the same quota of quoted measures, so a large folded group stays cheap.
 *
 * A named group (`group/bloc`), because each card inside holds its own `<details>` with plain
 * `group-open:` variants, and `group-open:` matches ANY open `.group` ancestor: an unnamed outer
 * group would flip the inner "Lire les N autres mesures" to "Replier" while it stays closed.
 */
function FoldedCandidates({
  group,
  summary,
  intro,
  entries,
  data,
}: {
  group: "sans-mesure" | "retirees";
  summary: string;
  intro?: string;
  entries: SubjectCandidateEntry[];
  data: SubjectPageData;
}) {
  return (
    <details
      data-candidate-group={group}
      className="group/bloc rounded-xl border border-border bg-card"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-primary hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden="true"
          className="h-4 w-4 shrink-0 transition-transform group-open/bloc:rotate-90 motion-reduce:transition-none"
        />
        {summary}
      </summary>
      <div className="border-t border-border">
        {intro !== undefined && <p className="px-4 pt-3 text-sm text-muted-foreground">{intro}</p>}
        <ul className="divide-y divide-border/60">
          {entries.map((entry) => (
            <CandidateRow key={entry.candidate.id} entry={entry} data={data} />
          ))}
        </ul>
      </div>
    </details>
  );
}

function FooterCard({ documented, total }: { documented: number; total: number }) {
  return (
    <p className="rounded-xl border border-border bg-card px-5 py-3.5 text-sm text-muted-foreground">
      {documented}{" "}
      {documented === 1 ? "candidature en cours porte" : "candidatures en cours portent"} une mesure
      sur ce thème, pour {total} {total === 1 ? "mesure" : "mesures"} au total. Jusqu&apos;à{" "}
      {QUOTED_MEASURE_LIMIT} mesures sont citées par candidature&nbsp;; la liste complète de chaque
      candidature est sur sa page de mesures, et chaque mesure a sa propre page. Les candidatures
      sans mesure en cours et les candidatures retirées restent sur la page, dans les blocs repliés
      sous la liste.
    </p>
  );
}

function MethodCard() {
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border bg-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      {/* What the two search states mean is stated by `MeasureMentionsGuide`. What is left here is
          the rule that decides
          whether a POSITION can appear at all, which is a different fact and belongs next to the
          link to the method page. */}
      <p className="max-w-3xl text-sm text-muted-foreground">
        En présidentielle, la plupart des mesures n&apos;ont jamais été soumises à un vote, et une
        position pour ou contre ne s&apos;affiche que pour une candidature qui siégeait au moment où
        un texte proche a été soumis. Une mesure sans position n&apos;est donc pas une mesure sans
        travail de notre part.
      </p>
      <Link
        href="/methodologie/mesures-presidentielle-2027"
        className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-primary px-5 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90"
      >
        Voir la méthode
      </Link>
    </section>
  );
}
