import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Info } from "lucide-react";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { MeasureBadge } from "@/components/measures/MeasureBadge";
import { ContextBlock } from "@/components/ui/ContextBlock";
import { CollectionPageJsonLd } from "@/components/seo/JsonLd";
import {
  MEASURE_BUDGET_EFFECT_NATURE_COUNT_LABELS,
  MEASURE_BUDGET_EFFECT_NATURE_LABELS,
  MEASURE_BUDGET_EFFECT_PERIOD_LABELS,
} from "@/config/labels";
import { ROUTES } from "@/config/routes";
import { SITE_URL } from "@/config/site";
import {
  getPresidentialDeclaredAmounts,
  type DeclaredAmountMeasure,
  type DeclaredAmountsCandidate,
} from "@/lib/data/presidential-declared-amounts";
import {
  formatEuroAmount,
  PRESIDENTIAL_DECLARED_AMOUNTS_PATH,
  splitEuroAmounts,
} from "@/lib/presidentielle/declared-amounts";
import { measureSourceLabel } from "@/lib/presidentielle/measure-source";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";
import { formatDate } from "@/lib/utils";

// ISR: 24h backstop. Real changes propagate on demand: a measure write busts election-measures:<id>.
export const revalidate = 86400;

const BASE_PATH = `/elections/${PRESIDENTIELLE_2027_SLUG}`;
const PAGE_TITLE = "Montants annoncés par les candidats à la présidentielle 2027";
const PAGE_DESCRIPTION =
  "Les mesures des candidats à la présidentielle 2027 qui citent un montant en euros, candidat par candidat, avec la source de chacune. Sans addition ni classement.";

/** Measures shown before the fold of a candidacy. The rest stays in the HTML, folded. */
const VISIBLE_MEASURES = 4;

// Underlined at rest (the `link-inline` rule) so the two links of a row read as links on a phone.
const ROW_LINK_CLASS = "link-inline inline-flex min-h-11 items-center text-sm font-bold";
const TEXT_LINK_CLASS =
  "inline-flex min-h-11 items-center text-primary underline underline-offset-2 hover:no-underline";

export async function generateMetadata(): Promise<Metadata> {
  const data = await getPresidentialDeclaredAmounts(PRESIDENTIELLE_2027_SLUG);
  return {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    // An empty list has nothing to send a reader to: out of the index until a measure matches.
    robots:
      data === null || data.citingMeasureCount === 0 ? { index: false, follow: true } : undefined,
    alternates: { canonical: PRESIDENTIAL_DECLARED_AMOUNTS_PATH },
  };
}

function plural(count: number, singular: string, pluralForm: string): string {
  return count > 1 ? pluralForm : singular;
}

function MeasureItem({
  measure,
  candidateName,
}: {
  measure: DeclaredAmountMeasure;
  candidateName: string;
}) {
  const source = measureSourceLabel(measure);
  // The row repeats 200 times and more: no icon and no text copied into a label. The wording is
  // tied to its link by reference, so a screen reader still hears which measure the link opens.
  const textId = `mesure-${measure.id}`;
  return (
    <li className="p-4 md:p-5">
      <p className="text-xs font-semibold text-muted-foreground-strong">{measure.themeLabel}</p>
      {/* The reviewed wording, unchanged: the amounts are set in bold, nothing is rewritten. */}
      <p id={textId} className="mt-1 text-sm leading-relaxed">
        {splitEuroAmounts(measure.text).map((segment, index) =>
          segment.isAmount ? (
            <strong key={index} className="whitespace-nowrap">
              {segment.text}
            </strong>
          ) : (
            segment.text
          )
        )}
      </p>
      {measure.budgetEffect && (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <MeasureBadge tier="qualification">
            {MEASURE_BUDGET_EFFECT_NATURE_LABELS[measure.budgetEffect.nature]}
          </MeasureBadge>
          {measure.budgetEffect.amountEuros !== null && (
            <span className="text-muted-foreground-strong">
              {formatEuroAmount(measure.budgetEffect.amountEuros)}
              {measure.budgetEffect.period !== "NON_PRECISEE" &&
                ` ${MEASURE_BUDGET_EFFECT_PERIOD_LABELS[measure.budgetEffect.period]}`}
            </span>
          )}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-x-4">
        <Link
          href={`${BASE_PATH}/mesures/${measure.slug}`}
          prefetch={false}
          aria-label={`Voir la mesure de ${candidateName}`}
          aria-describedby={textId}
          className={ROW_LINK_CLASS}
        >
          Voir la mesure
        </Link>
        {measure.sourceUrl && (
          <a
            href={measure.sourceUrl}
            target="_blank"
            rel="nofollow noopener noreferrer"
            aria-label={`${source}, source, lien externe`}
            className={ROW_LINK_CLASS}
          >
            {source}
          </a>
        )}
      </div>
    </li>
  );
}

function CandidateSection({ candidate }: { candidate: DeclaredAmountsCandidate }) {
  const count = candidate.measures.length;
  const visible = candidate.measures.slice(0, VISIBLE_MEASURES);
  const folded = candidate.measures.slice(VISIBLE_MEASURES);
  const headingId = `montants-${candidate.slug}`;
  return (
    <article
      aria-labelledby={headingId}
      className="scroll-mt-20 overflow-hidden rounded-2xl border bg-card"
      id={candidate.slug}
    >
      <div className="flex items-start gap-3 border-b border-border p-4 md:p-5">
        <span
          aria-hidden="true"
          className="mt-1 h-10 w-1.5 shrink-0 rounded-full bg-primary"
          style={candidate.accentColor ? { backgroundColor: candidate.accentColor } : undefined}
        />
        <div className="min-w-0">
          <h3 id={headingId} className="font-display text-xl font-extrabold">
            <Link
              href={`${BASE_PATH}/candidats/${candidate.slug}`}
              prefetch={false}
              className="hover:underline"
            >
              {candidate.name}
            </Link>
          </h3>
          {candidate.partyLabel && (
            <p className="text-sm text-muted-foreground-strong">{candidate.partyLabel}</p>
          )}
          <p className="mt-1 text-sm text-muted-foreground-strong">
            {count} {plural(count, "mesure cite", "mesures citent")} un montant en euros, sur{" "}
            {candidate.publishedMeasureCount}{" "}
            {plural(candidate.publishedMeasureCount, "mesure publiée", "mesures publiées")}.
          </p>
          {candidate.labelCounts && (
            <p className="mt-1 text-sm text-muted-foreground-strong">
              Relues par Poligraph :{" "}
              {candidate.labelCounts
                .map(
                  ({ nature, count }) =>
                    `${count} ${MEASURE_BUDGET_EFFECT_NATURE_COUNT_LABELS[nature][count > 1 ? 1 : 0]}`
                )
                .join(", ")}
              .
            </p>
          )}
        </div>
      </div>
      <ul className="divide-y divide-border">
        {visible.map((measure) => (
          <MeasureItem key={measure.id} measure={measure} candidateName={candidate.name} />
        ))}
      </ul>
      {folded.length > 0 && (
        // Folded, but in the served HTML: every measure keeps its link for readers and crawlers.
        <details className="border-t border-border">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-bold text-primary md:px-5">
            Afficher{" "}
            {plural(folded.length, "la mesure suivante", `les ${folded.length} autres mesures`)}
          </summary>
          <ul className="divide-y divide-border border-t border-border">
            {folded.map((measure) => (
              <MeasureItem key={measure.id} measure={measure} candidateName={candidate.name} />
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}

export default async function PresidentialDeclaredAmountsPage() {
  const data = await getPresidentialDeclaredAmounts(PRESIDENTIELLE_2027_SLUG);
  if (data === null) notFound();

  const withAmounts = data.candidates.filter((candidate) => candidate.measures.length > 0);
  const withoutAmounts = data.candidates.filter((candidate) => candidate.measures.length === 0);

  return (
    <div className="container mx-auto space-y-6 px-4 pb-10 pt-4 md:space-y-8">
      <CollectionPageJsonLd
        name={PAGE_TITLE}
        description={PAGE_DESCRIPTION}
        url={`${SITE_URL}${PRESIDENTIAL_DECLARED_AMOUNTS_PATH}`}
        numberOfItems={data.citingMeasureCount}
        dateModified={data.lastReviewedAt?.toISOString()}
      />
      <Breadcrumb
        items={[
          { label: "Élections", href: "/elections" },
          { label: "Présidentielle 2027", href: BASE_PATH },
          { label: "Montants annoncés" },
        ]}
      />

      <header className="max-w-3xl space-y-2 md:space-y-3">
        <p className="text-xs font-bold uppercase tracking-widest text-brand-on-surface">
          Présidentielle 2027
        </p>
        <h1 className="font-display text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl md:text-5xl">
          {PAGE_TITLE}
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground md:text-lg">
          Les mesures publiées dont le texte cite un montant en euros, candidat par candidat. Chaque
          mesure renvoie au document où elle figure, pour que chacun puisse vérifier le chiffre.
        </p>
      </header>

      {/* Above the list on every screen size: without it a count reads as a grade. */}
      <ContextBlock
        icon={Info}
        title="Comment lire cette page"
        titleId="montants-lecture"
        className="max-w-3xl"
      >
        <ul className="space-y-2 text-sm leading-relaxed">
          <li>
            <strong>Une seule règle, pour tous.</strong> Une mesure figure ici quand son texte
            contient un nombre suivi de « euros », « € » ou « centimes ».
          </li>
          <li>
            <strong>Ce n{"'"}est pas un chiffrage.</strong> Le montant cité peut être une dépense,
            une recette, un seuil ou un salaire. Poligraph ne les additionne pas.
          </li>
          <li>
            <strong>Une étiquette, après relecture.</strong> Quand une personne de Poligraph a relu
            la mesure, une étiquette dit ce que le texte annonce : une dépense, une économie, une
            recette, une baisse de recettes, ou un simple montant de référence (seuil, salaire,
            prix). Le montant reste celui du candidat.
          </li>
          <li>
            <strong>Ni note ni classement.</strong> Un montant annoncé n{"'"}est pas un programme
            financé, et une mesure sans montant n{"'"}est pas une mesure gratuite. Le nombre de
            mesures publiées dépend de ce que chaque candidature a rendu public et de ce que
            Poligraph a déjà traité.
          </li>
        </ul>
      </ContextBlock>

      {withAmounts.length > 0 ? (
        <section aria-labelledby="montants-liste" className="space-y-4">
          <div className="space-y-1">
            <h2 id="montants-liste" className="font-display text-xl font-bold md:text-2xl">
              {data.citingMeasureCount}{" "}
              {plural(data.citingMeasureCount, "mesure cite", "mesures citent")} un montant en euros
            </h2>
            <p className="text-sm text-muted-foreground">
              Candidatures par ordre alphabétique, mesures dans l{"'"}ordre des thèmes.
            </p>
          </div>

          <nav aria-label="Aller à une candidature">
            <ul className="flex flex-wrap gap-2">
              {withAmounts.map((candidate) => (
                <li key={candidate.candidacyId}>
                  <a
                    href={`#${candidate.slug}`}
                    className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-3 text-sm font-semibold hover:border-primary/50 hover:text-primary"
                  >
                    {candidate.name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
            {withAmounts.map((candidate) => (
              <CandidateSection key={candidate.candidacyId} candidate={candidate} />
            ))}
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-border bg-card p-6">
          <h2 className="font-display text-xl font-bold">
            Aucune mesure publiée ne cite de montant
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Poligraph n{"'"}a pas encore publié de mesure dont le texte cite un montant en euros.
          </p>
        </section>
      )}

      {withoutAmounts.length > 0 && (
        <section aria-labelledby="montants-sans" className="max-w-3xl space-y-2">
          <h2 id="montants-sans" className="font-display text-xl font-bold md:text-2xl">
            Programmes publiés sans montant en euros
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Aucune des mesures publiées de ces candidatures ne cite de montant en euros.
          </p>
          <ul className="flex flex-wrap gap-x-4">
            {withoutAmounts.map((candidate) => (
              <li key={candidate.candidacyId}>
                <Link
                  href={`${BASE_PATH}/candidats/${candidate.slug}`}
                  prefetch={false}
                  className={`${TEXT_LINK_CLASS} text-sm`}
                >
                  {candidate.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="max-w-3xl space-y-1 border-t border-border pt-3 text-sm text-muted-foreground">
        <p>
          Source : mesures publiées et relues par Poligraph
          {data.lastReviewedAt && <>, dernière relecture le {formatDate(data.lastReviewedAt)}</>}.
          Les candidatures retirées et celles dont Poligraph n{"'"}a pas encore traité le programme
          ne figurent pas sur cette page.
        </p>
        <ul className="flex flex-wrap gap-x-4">
          <li>
            <Link href="/methodologie/mesures-presidentielle-2027" className={TEXT_LINK_CLASS}>
              Méthode et sources
            </Link>
          </li>
          <li>
            <Link href={ROUTES.budgetEtDette} prefetch={false} className={TEXT_LINK_CLASS}>
              Comprendre le budget et la dette
            </Link>
          </li>
          <li>
            <Link href={`${BASE_PATH}/candidats`} prefetch={false} className={TEXT_LINK_CLASS}>
              Toutes les candidatures
            </Link>
          </li>
        </ul>
      </footer>
    </div>
  );
}
