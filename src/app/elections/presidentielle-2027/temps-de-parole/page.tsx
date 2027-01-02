import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { CollectionPageJsonLd } from "@/components/seo/JsonLd";
import { SpeakingTimeBar } from "@/components/speaking-time/SpeakingTimeBar";
import { SITE_URL } from "@/config/site";
import {
  ARCOM_LICENSE_LABEL,
  PARTY_SPEAKING_TIME_PATH,
  PRESIDENTIAL_SPEAKING_TIME_PATH,
  SPEAKING_TIME_METHOD_PATH,
} from "@/config/speaking-time";
import { getPresidentialSpeakingTime } from "@/lib/data/speaking-time";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";
import {
  compareBySurname,
  hasPresidentialSpeakingTime,
  formatIsoDay,
  formatMonth,
  formatSpeakingDuration,
} from "@/lib/speaking-time/aggregate";
import type {
  CampaignPhase,
  MonthlyCandidateTime,
  SpeakingTimeSource,
} from "@/types/speaking-time";

// ISR: 24h backstop. An import that changes a file purges the speaking-time tag on demand.
export const revalidate = 86400;

const BASE_PATH = `/elections/${PRESIDENTIELLE_2027_SLUG}`;
const PAGE_TITLE = "Temps de parole des candidats à la présidentielle 2027";
const PAGE_DESCRIPTION =
  "Le temps de parole des candidats à la présidentielle 2027 à la télévision et à la radio, période par période, d'après les relevés de l'Arcom. Sans classement ni jugement.";

export async function generateMetadata(): Promise<Metadata> {
  const data = await getPresidentialSpeakingTime(PRESIDENTIELLE_2027_SLUG);
  return {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    // Nothing to send a reader to before the first file: out of the index until then.
    robots: hasPresidentialSpeakingTime(data) ? undefined : { index: false, follow: true },
    alternates: { canonical: PRESIDENTIAL_SPEAKING_TIME_PATH },
  };
}

function byLabel<T extends { label: string }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => compareBySurname(a.label, b.label));
}

function SourceLine({ source }: { source: SpeakingTimeSource }) {
  return (
    <p className="text-xs leading-relaxed text-muted-foreground-strong">
      Source :{" "}
      <a href={source.url} target="_blank" rel="noopener noreferrer" className="link-inline">
        Arcom, fichier publié le {formatIsoDay(source.publishedAt)} sur data.gouv.fr
        <span className="sr-only"> (ouvre un nouvel onglet)</span>
      </a>{" "}
      ({ARCOM_LICENSE_LABEL}).
    </p>
  );
}

function candidateHref(slug: string | null): string | undefined {
  if (slug === null) return undefined;
  return `/politiques/${slug}`;
}

function PhaseList({ phase }: { phase: CampaignPhase }) {
  const rows = byLabel(phase.candidates);
  const max = Math.max(...rows.map((row) => row.candidateSeconds + row.supportSeconds), 0);
  return (
    <>
      <ul className="space-y-3">
        {rows.map((row) => (
          <li key={row.label}>
            <SpeakingTimeBar
              label={row.label}
              seconds={row.candidateSeconds + row.supportSeconds}
              max={max}
              href={candidateHref(row.politicianSlug)}
            />
            <p className="mt-0.5 text-xs tabular-nums text-muted-foreground-strong">
              En personne {formatSpeakingDuration(row.candidateSeconds)}, soutiens{" "}
              {formatSpeakingDuration(row.supportSeconds)}
              {phase.hasAntenna &&
                `, temps d'antenne ${formatSpeakingDuration(row.antennaSeconds)}`}
            </p>
          </li>
        ))}
      </ul>
      <SourceLine source={phase.source} />
    </>
  );
}

function phaseTitle(phase: CampaignPhase): string {
  return `Du ${formatIsoDay(phase.periodStart)} au ${formatIsoDay(phase.periodEnd)}`;
}

function MonthlyList({
  month,
  source,
  candidates,
}: {
  month: string;
  source: SpeakingTimeSource;
  candidates: readonly MonthlyCandidateTime[];
}) {
  // Already by surname: the order of getPublicPresidentialCandidates, shared with the hub.
  const rows = candidates;
  const max = Math.max(...rows.map((row) => row.seconds), 0);
  return (
    <section aria-labelledby="temps-mensuel" className="max-w-3xl space-y-3">
      <div className="space-y-1">
        <h2 id="temps-mensuel" className="font-display text-xl font-bold md:text-2xl">
          {formatMonth(month)}, hors campagne
        </h2>
        <p className="text-sm text-muted-foreground-strong">
          Aucun relevé de campagne publié pour l{"'"}instant : dernier mois publié par l{"'"}Arcom.
        </p>
      </div>
      <ul className="space-y-3">
        {rows.map((row) => (
          <li key={row.politicianSlug}>
            <SpeakingTimeBar
              label={row.label}
              seconds={row.seconds}
              max={max}
              href={candidateHref(row.politicianSlug)}
            />
          </li>
        ))}
      </ul>
      <SourceLine source={source} />
    </section>
  );
}

export default async function PresidentialSpeakingTimePage() {
  const [data, partyViewLinked] = await Promise.all([
    getPresidentialSpeakingTime(PRESIDENTIELLE_2027_SLUG),
    isFeatureEnabled("STATISTIQUES_SECTION"),
  ]);
  const phases = data?.phases ?? [];
  const monthly = data?.monthly ?? null;
  const [current, ...earlier] = phases;
  let itemCount = monthly?.candidates.length ?? 0;
  if (current) itemCount = current.candidates.length;
  let dateModified = monthly?.source.publishedAt;
  if (current) dateModified = current.source.publishedAt;

  return (
    <div className="container mx-auto space-y-5 px-4 pb-10 pt-4 md:space-y-8">
      <CollectionPageJsonLd
        name={PAGE_TITLE}
        description={PAGE_DESCRIPTION}
        url={`${SITE_URL}${PRESIDENTIAL_SPEAKING_TIME_PATH}`}
        numberOfItems={itemCount}
        dateModified={dateModified}
      />
      <Breadcrumb
        items={[
          { label: "Élections", href: "/elections" },
          { label: "Présidentielle 2027", href: BASE_PATH },
          { label: "Temps de parole" },
        ]}
      />

      {/* Kept short on purpose: the figures must start on the first screen of a phone. */}
      <header className="max-w-3xl space-y-2">
        <h1 className="font-display text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl md:text-5xl">
          {PAGE_TITLE}
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground-strong md:text-base">
          Avant la campagne officielle, la règle est l{"'"}équité, puis l{"'"}égalité. Les chaînes
          répartissent le temps, l{"'"}Arcom contrôle.{" "}
          <Link href={SPEAKING_TIME_METHOD_PATH} prefetch={false} className="link-inline">
            Critères et méthode
          </Link>
        </p>
      </header>

      {current && (
        <section aria-labelledby="temps-periode" className="max-w-3xl space-y-3">
          <h2 id="temps-periode" className="font-display text-xl font-bold md:text-2xl">
            {phaseTitle(current)}
          </h2>
          <PhaseList phase={current} />
        </section>
      )}

      {earlier.length > 0 && (
        <section aria-labelledby="temps-periodes-precedentes" className="max-w-3xl space-y-2">
          <h2 id="temps-periodes-precedentes" className="font-display text-lg font-bold">
            Périodes précédentes
          </h2>
          {earlier.map((phase) => (
            // Folded, but in the served HTML: every period stays readable by crawlers.
            <details key={phase.periodStart} className="group rounded-lg border bg-card">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-bold text-primary [&::-webkit-details-marker]:hidden">
                {phaseTitle(phase)}
                <ChevronDown
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180"
                />
              </summary>
              <div className="space-y-3 border-t p-4">
                <PhaseList phase={phase} />
              </div>
            </details>
          ))}
        </section>
      )}

      {!current && monthly && monthly.candidates.length > 0 && (
        <MonthlyList
          month={monthly.month}
          source={monthly.source}
          candidates={monthly.candidates}
        />
      )}

      {!hasPresidentialSpeakingTime(data) && (
        <section className="max-w-3xl rounded-2xl border border-border bg-card p-6">
          <h2 className="font-display text-xl font-bold">Premier relevé attendu</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground-strong">
            Le tableau se remplit dès que l{"'"}Arcom publie son premier relevé sur data.gouv.fr.
          </p>
        </section>
      )}

      <p className="max-w-3xl text-sm text-muted-foreground-strong">
        Temps de parole hors élection sur chaque fiche, par exemple depuis la{" "}
        <Link href={`${BASE_PATH}/candidats`} prefetch={false} className="link-inline">
          liste des candidats
        </Link>
        .
        {partyViewLinked && (
          <>
            {" "}
            Hors campagne, la répartition par parti est sur la page{" "}
            <Link href={PARTY_SPEAKING_TIME_PATH} prefetch={false} className="link-inline">
              temps de parole des partis
            </Link>
            .
          </>
        )}
      </p>
    </div>
  );
}
