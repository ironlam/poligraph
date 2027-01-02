import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { DatasetJsonLd } from "@/components/seo/JsonLd";
import { StatisticsPageLayout } from "@/components/stats/StatisticsPageLayout";
import { SITE_URL } from "@/config/site";
import {
  ARCOM_LICENSE_LABEL,
  PARTY_SPEAKING_TIME_PATH,
  PRESIDENTIAL_SPEAKING_TIME_PATH,
  SPEAKING_TIME_METHOD_PATH,
  SPEAKING_TIME_NIGHT_RULE,
  SPEAKING_TIME_PARTY_MIN_SHARE,
} from "@/config/speaking-time";
import { getPartySpeakingTime } from "@/lib/data/speaking-time";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { formatIsoDay } from "@/lib/speaking-time/aggregate";
import {
  formatLongDuration,
  formatMonthRange,
  formatShare,
} from "@/lib/speaking-time/party-shares";
import type { PartySpeakingShare, PartySpeakingTime } from "@/types/speaking-time";

// ISR: 24h backstop. An import that changes a file purges the speaking-time tag on demand.
export const revalidate = 86400;

const PAGE_TITLE = "Temps de parole des partis à la télévision et à la radio";
const PAGE_SUBTITLE =
  "Part de chaque appartenance politique et de l'exécutif dans le temps de parole relevé par l'Arcom.";
const UNPUBLISHED_AFFILIATION = "Appartenance non publiée";
const MIN_SHARE_LABEL = `${(SPEAKING_TIME_PARTY_MIN_SHARE * 100).toLocaleString("fr-FR")}\u00a0%`;

function describe(view: PartySpeakingTime | null): string {
  if (!view) {
    return "Part de chaque appartenance politique et de l'exécutif dans le temps de parole relevé par l'Arcom à la télévision et à la radio, dès la publication des relevés.";
  }
  return `Part de chaque appartenance politique et de l'exécutif dans le temps de parole relevé par l'Arcom à la télévision et à la radio, ${formatMonthRange(view.firstMonth, view.lastMonth)} (${view.monthCount} mois publiés). Parts brutes, toutes antennes confondues, avec la source.`;
}

export async function generateMetadata(): Promise<Metadata> {
  const view = await getPartySpeakingTime();
  return {
    title: PAGE_TITLE,
    description: describe(view),
    // Nothing to show before the first monthly file: out of the index until then, as in the sitemap.
    robots: view ? undefined : { index: false, follow: true },
    alternates: { canonical: PARTY_SPEAKING_TIME_PATH },
  };
}

/** « 1 appartenance », « 74 appartenances ». */
function appartenances(count: number): string {
  return `${count} appartenance${count > 1 ? "s" : ""}`;
}

function affiliationName(row: PartySpeakingShare): string {
  return row.label ?? UNPUBLISHED_AFFILIATION;
}

function Bar({ seconds, max, muted }: { seconds: number; max: number; muted?: boolean }) {
  let width = 0;
  if (max > 0 && seconds > 0) width = Math.max(1, Math.round((seconds / max) * 100));
  return (
    <div className="mt-1 h-2 rounded-full bg-muted" aria-hidden="true">
      <div
        className={`h-2 rounded-full ${muted ? "bg-muted-foreground" : "bg-primary"}`}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

function ShareRow({ row, max }: { row: PartySpeakingShare; max: number }) {
  const name = affiliationName(row);
  return (
    <tr className="align-top">
      <th scope="row" className="py-2 pr-3 text-left font-medium">
        {row.partySlug ? (
          <Link href={`/partis/${row.partySlug}`} prefetch={false} className="link-inline">
            {name}
          </Link>
        ) : (
          name
        )}
        <Bar seconds={row.seconds} max={max} />
      </th>
      <td className="py-2 pl-2 text-right font-semibold tabular-nums">{formatShare(row.share)}</td>
      <td className="whitespace-nowrap py-2 pl-3 text-right tabular-nums text-muted-foreground-strong">
        {formatLongDuration(row.seconds)}
      </td>
    </tr>
  );
}

function TableHead() {
  return (
    <thead>
      <tr className="border-b text-xs text-muted-foreground-strong">
        <th scope="col" className="pb-2 text-left font-medium">
          Appartenance
        </th>
        <th scope="col" className="pb-2 pl-2 text-right font-medium">
          Part
        </th>
        <th scope="col" className="pb-2 pl-3 text-right font-medium">
          Durée
        </th>
      </tr>
    </thead>
  );
}

function Sources({ view }: { view: PartySpeakingTime }) {
  return (
    <p className="text-xs leading-relaxed text-muted-foreground-strong">
      Source : Arcom, relevés mensuels {formatMonthRange(view.firstMonth, view.lastMonth)},{" "}
      {view.sources.map((source, index) => (
        <span key={source.url}>
          {index > 0 && ", "}
          <a href={source.url} target="_blank" rel="noopener noreferrer" className="link-inline">
            jeu publié sur data.gouv.fr, mis à jour le {formatIsoDay(source.publishedAt)}
            <span className="sr-only"> (ouvre un nouvel onglet)</span>
          </a>
        </span>
      ))}{" "}
      ({ARCOM_LICENSE_LABEL}). Appartenances telles que publiées par l{"'"}Arcom. Calcul des parts :
      Poligraph.
    </p>
  );
}

export default async function PartySpeakingTimePage() {
  if (!(await isFeatureEnabled("STATISTIQUES_SECTION"))) notFound();
  const view = await getPartySpeakingTime();

  return (
    <StatisticsPageLayout active="parole" title={PAGE_TITLE} description={PAGE_SUBTITLE}>
      {view ? <PartyView view={view} /> : <EmptyState />}
    </StatisticsPageLayout>
  );
}

function EmptyState() {
  return (
    <section className="mt-6 max-w-3xl rounded-2xl border border-border bg-card p-6">
      <h2 className="font-display text-xl font-bold">Premier relevé attendu</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground-strong">
        La répartition s{"'"}affiche dès que Poligraph a importé un relevé mensuel de l{"'"}Arcom.
      </p>
    </section>
  );
}

function PartyView({ view }: { view: PartySpeakingTime }) {
  const period = formatMonthRange(view.firstMonth, view.lastMonth);
  const othersSeconds = view.others.reduce((sum, row) => sum + row.seconds, 0);
  // One scale for every bar drawn, the « Autres » total included, so none passes 100 %.
  const max = Math.max(
    view.executive.seconds,
    othersSeconds,
    ...view.listed.map((row) => row.seconds)
  );
  const lead = view.listed.slice(0, 3);
  const latestSource = view.sources
    .map((source) => source.publishedAt)
    .sort()
    .at(-1);
  const sourceForLd = [...view.sources]
    .sort((a, b) => a.publishedAt.localeCompare(b.publishedAt))
    .at(-1);

  return (
    <div className="mt-5 max-w-3xl space-y-5">
      {sourceForLd && (
        <DatasetJsonLd
          name={PAGE_TITLE}
          description={describe(view)}
          url={`${SITE_URL}${PARTY_SPEAKING_TIME_PATH}`}
          dateModified={latestSource}
          source={{
            name: "Temps de parole des partis et personnalités politiques (Arcom)",
            description:
              "Relevés mensuels du temps de parole des personnalités politiques à la télévision et à la radio, publiés par l'Arcom.",
            url: sourceForLd.url,
            creator: { name: "Arcom", url: "https://www.arcom.fr" },
            license: "https://www.etalab.gouv.fr/licence-ouverte-open-licence",
          }}
        />
      )}

      {/* A sentence a reader, a search engine or an assistant can quote with its period. No
          comparative word: the executive is not always above every affiliation. */}
      <p className="leading-relaxed">
        {period.charAt(0).toUpperCase() + period.slice(1)} ({view.monthCount} mois publiés), l{"'"}
        exécutif représente {formatShare(view.executive.share)} du temps de parole politique relevé
        par l{"'"}Arcom.
        {lead.length > 0 && (
          <>
            {" "}
            Appartenances les plus présentes :{" "}
            {lead.map((row, index) => (
              <span key={row.label ?? UNPUBLISHED_AFFILIATION}>
                {index > 0 && ", "}
                {affiliationName(row)} ({formatShare(row.share)})
              </span>
            ))}
            .
          </>
        )}
      </p>

      <aside
        aria-label="À lire avant les chiffres"
        className="rounded-lg border border-border bg-card p-3 text-sm leading-relaxed text-muted-foreground-strong"
      >
        Ce sont des parts brutes : Poligraph additionne les relevés de chaque personnalité, toutes
        chaînes, radios et émissions confondues. Ce n{"'"}est pas le décompte de l{"'"}Arcom, qui
        apprécie l{"'"}équité antenne par antenne, par trimestre.{" "}
        <Link href={SPEAKING_TIME_METHOD_PATH} prefetch={false} className="link-inline">
          Méthode et règles
        </Link>
      </aside>

      <section aria-labelledby="parts-titre" className="space-y-3">
        <h2 id="parts-titre" className="font-display text-xl font-bold md:text-2xl">
          Répartition {period}
        </h2>
        <table className="w-full text-sm">
          <caption className="sr-only">
            Part du temps de parole par appartenance politique, {period}
          </caption>
          <TableHead />
          <tbody>
            <tr className="border-b align-top">
              <th scope="row" className="py-2 pr-3 text-left font-medium">
                Exécutif
                <span className="block text-xs font-normal text-muted-foreground-strong">
                  {view.executive.labels.join(", ")}
                </span>
                <Bar seconds={view.executive.seconds} max={max} muted />
              </th>
              <td className="py-2 pl-2 text-right font-semibold tabular-nums">
                {formatShare(view.executive.share)}
              </td>
              <td className="whitespace-nowrap py-2 pl-3 text-right tabular-nums text-muted-foreground-strong">
                {formatLongDuration(view.executive.seconds)}
              </td>
            </tr>
            {view.listed.map((row) => (
              <ShareRow key={row.label ?? UNPUBLISHED_AFFILIATION} row={row} max={max} />
            ))}
            {view.others.length > 0 && (
              <tr className="align-top">
                <th scope="row" className="py-2 pr-3 text-left font-medium">
                  Autres ({appartenances(view.others.length)} sous {MIN_SHARE_LABEL})
                  <Bar seconds={othersSeconds} max={max} />
                </th>
                <td className="py-2 pl-2 text-right font-semibold tabular-nums">
                  {formatShare(othersSeconds / view.countedSeconds)}
                </td>
                <td className="whitespace-nowrap py-2 pl-3 text-right tabular-nums text-muted-foreground-strong">
                  {formatLongDuration(othersSeconds)}
                </td>
              </tr>
            )}
          </tbody>
        </table>

        {view.others.length > 0 && (
          // Folded, but in the served HTML. Bounded by the Arcom's list of affiliations (74 under
          // the threshold in 2025), whatever the number of months.
          <details className="group rounded-lg border bg-card">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-bold text-primary [&::-webkit-details-marker]:hidden">
              {view.others.length > 1
                ? `Détail des ${view.others.length} autres appartenances`
                : "Détail de l'autre appartenance"}
              <ChevronDown
                aria-hidden="true"
                className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180"
              />
            </summary>
            <div className="border-t px-4 pb-2">
              <table className="w-full text-sm">
                <caption className="sr-only">Appartenances sous le seuil d{"'"}affichage</caption>
                <TableHead />
                <tbody>
                  {view.others.map((row) => (
                    <ShareRow key={row.label ?? UNPUBLISHED_AFFILIATION} row={row} max={max} />
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}

        {view.spansNightRule && (
          <p className="text-sm leading-relaxed text-muted-foreground-strong">
            Depuis le 1er octobre 2026, l{"'"}Arcom ne compte plus les propos diffusés entre minuit
            et 5 h 59 (
            <a
              href={SPEAKING_TIME_NIGHT_RULE.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="link-inline"
            >
              {SPEAKING_TIME_NIGHT_RULE.sourceLabel}
              <span className="sr-only"> (ouvre un nouvel onglet)</span>
            </a>
            ). Cette période additionne des mois relevés avant et après ce changement.
          </p>
        )}

        {view.presidentOutsideDebateSeconds > 0 && (
          <p className="text-sm leading-relaxed text-muted-foreground-strong">
            Les propos du président de la République hors débat politique national (
            {formatLongDuration(view.presidentOutsideDebateSeconds)}) sont relevés à part : l{"'"}
            Arcom ne les compte pas dans le temps de l{"'"}exécutif, ils n{"'"}entrent dans aucune
            part.
          </p>
        )}

        <Sources view={view} />
      </section>

      <p className="text-sm text-muted-foreground-strong">
        Pendant la présidentielle, l{"'"}Arcom relève aussi le temps de chaque candidat et de ses
        soutiens :{" "}
        <Link href={PRESIDENTIAL_SPEAKING_TIME_PATH} prefetch={false} className="link-inline">
          temps de parole des candidats
        </Link>
        .
      </p>
    </div>
  );
}
