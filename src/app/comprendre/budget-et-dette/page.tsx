import { ActionLink } from "@/components/ui/ActionLink";
import type { Metadata } from "next";
import { ChevronDown } from "lucide-react";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/legislation/StatusBadge";
import { BookOpen, CircleHelp } from "lucide-react";
import { BudgetCandidates } from "@/components/budget/BudgetCandidates";
import { BudgetDecisionRow } from "@/components/budget/BudgetDecisionRow";
import { ThemeFactChecks } from "@/components/factchecks/ThemeFactChecks";
import { ChapterHeading } from "@/components/ui/ChapterHeading";
import { NewsletterPageLink } from "@/components/newsletter/NewsletterPageLink";
import { newsletterLinkFor } from "@/config/newsletter";
import { ContextBlock } from "@/components/ui/ContextBlock";
import { TerritoireOnglets } from "@/components/territoires/TerritoireOnglets";
import { CollectionPageJsonLd, FAQJsonLd, ItemListJsonLd } from "@/components/seo/JsonLd";
import {
  BUDGET_FORECASTS,
  FIGURE_STATE_LABELS,
  PUBLIC_DEBT,
  PUBLIC_DEBT_COMPONENTS,
  PUBLIC_DEBT_RATIO,
  PUBLIC_FINANCE_SOURCES,
  type PublicFinanceFigure,
} from "@/config/finances-publiques";
import { GLOSSAIRE_BUDGET_IDS, glossaireTermes } from "@/config/glossaire-parlement";
import { CHAMBER_LABELS } from "@/config/labels";
import { ROUTES } from "@/config/routes";
import { presidentialReaderGuidePath } from "@/lib/presidentielle/reader-guide-paths";
import { SITE_URL } from "@/config/site";
import {
  BUDGET_PROCEDURE_SOURCES,
  BUDGET_TEXTE_LABELS,
  BUDGET_TEXTE_OFFICIAL_LABELS,
  BUDGET_YEAR,
  budgetEtapeLabel,
} from "@/lib/budget/textes";
import { getBudgetData, latestBudgetDecisionDate, type BudgetTexteData } from "@/lib/data/budget";
import { getBudgetCandidates } from "@/lib/data/budget-candidates";
import { getThemeFactChecks } from "@/lib/data/factcheck-theme";
import { PRESIDENTIAL_DECLARED_AMOUNTS_PATH } from "@/lib/presidentielle/declared-amounts";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";
import { themeToSlug } from "@/lib/theme-utils";
import { formatDate } from "@/lib/utils";
import {
  adoptionSources,
  adoptionStatus,
  showsDossierBadge,
  allDecisions,
  budgetFaq,
  debtShares,
  decisionCountLabel,
  formatBillions,
  formatIsoDate,
  formatShare,
  pageDescription,
  pageTitle,
} from "./page-text";

// ISR: 24h backstop. Real changes propagate through the tags of the reads: votes, fact-checks,
// and the measures and candidacies of the presidential election.
export const revalidate = 86400;

export async function generateMetadata(): Promise<Metadata> {
  const data = await getBudgetData(BUDGET_YEAR);
  return {
    title: pageTitle(data),
    description: pageDescription(data),
    alternates: { canonical: ROUTES.budgetEtDette },
  };
}

/** One colour per sub-sector, in the order of the config. Tokens only, so both themes follow. */
const SEGMENT_CLASSES = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4"];

/** One word each: the five tabs share one line down to 320 px. */
const ONGLETS = [
  { label: "Dette", href: "#dette" },
  { label: "Votes", href: "#votes" },
  { label: "Candidats", href: "#candidats" },
  { label: "Questions", href: "#questions" },
  { label: "Méthode", href: "#methode" },
];

const EXTERNAL_LINK_CLASS =
  "inline-flex min-h-11 items-center text-link underline decoration-link/40 underline-offset-4 hover:decoration-link";

function FigureCard({ figure }: { figure: PublicFinanceFigure }) {
  return (
    <li className="rounded-lg border bg-card p-3">
      <p className="text-xs text-muted-foreground sm:text-sm">
        {figure.label}, {figure.period.toLowerCase()}
      </p>
      <p className="mt-1 text-xl font-display font-extrabold tabular-nums sm:text-2xl">
        {figure.value}
      </p>
      <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">{FIGURE_STATE_LABELS[figure.state]}</Badge>
        <span>{figure.author}</span>
      </p>
    </li>
  );
}

function DebtBreakdown() {
  const shares = debtShares();
  return (
    <div className="mt-6">
      <h3 className="font-semibold mb-2">Qui porte cette dette</h3>
      <div className="flex h-4 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
        {shares.map((s, i) => (
          <div key={s.id} className={SEGMENT_CLASSES[i]} style={{ width: `${s.share}%` }} />
        ))}
      </div>
      <ul className="mt-3 space-y-2 text-sm">
        {PUBLIC_DEBT_COMPONENTS.map((c, i) => (
          <li key={c.id} className="flex gap-3">
            <span
              className={`mt-1.5 h-3 w-3 shrink-0 rounded-sm ${SEGMENT_CLASSES[i]}`}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap justify-between gap-x-4">
                <span className="font-medium">{c.label}</span>
                <span className="tabular-nums">
                  {formatBillions(c.amount)}{" "}
                  <span className="text-muted-foreground">
                    ({formatShare(shares[i]?.share ?? 0)})
                  </span>
                </span>
              </span>
              <span className="hidden text-muted-foreground sm:block">{c.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TexteSection({ texte }: { texte: BudgetTexteData }) {
  const id = `texte-${texte.texte.toLowerCase()}`;
  const last = texte.decisions.at(-1);
  // Most recent first under the fold, the reading order of someone catching up.
  const earlier = texte.decisions.slice(0, -1).reverse();
  const adoption = adoptionStatus(texte, BUDGET_YEAR);
  return (
    <section aria-labelledby={id} className="mt-6">
      <h3 id={id} className="text-xl font-display font-bold">
        {BUDGET_TEXTE_LABELS[texte.texte]} {BUDGET_YEAR}
      </h3>
      <p className="text-sm text-muted-foreground first-letter:uppercase">
        {BUDGET_TEXTE_OFFICIAL_LABELS[texte.texte]} pour {BUDGET_YEAR}
      </p>
      {texte.dossier && (
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {showsDossierBadge(texte, BUDGET_YEAR) && <StatusBadge status={texte.dossier.status} />}
          <ActionLink href={ROUTES.dossierDetail(texte.dossier.slug)}>
            Le dossier législatif et tous ses scrutins
          </ActionLink>
        </p>
      )}
      {adoption && (
        // The answer to "le budget a-t-il été voté", in the same words as the FAQ below.
        <p className="mt-2 text-sm first-letter:uppercase">{adoption}</p>
      )}
      {last ? (
        <>
          <p className="mt-2 text-sm font-semibold">Dernier vote structurant enregistré</p>
          <ol className="mt-2">
            <BudgetDecisionRow decision={last} />
          </ol>
          {earlier.length > 0 && (
            // Folded, not removed: every scrutin link stays in the server HTML.
            <details className="group mt-3 rounded-lg border">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 text-sm font-semibold text-link [&::-webkit-details-marker]:hidden">
                {earlier.length > 1
                  ? `Les ${earlier.length} votes précédents`
                  : "Le vote précédent"}
                <ChevronDown
                  className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </summary>
              <ol className="space-y-3 border-t p-3">
                {earlier.map((d) => (
                  <BudgetDecisionRow key={d.id} decision={d} />
                ))}
              </ol>
            </details>
          )}
        </>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          Aucun vote sur une partie, sur l&apos;ensemble ou sur une motion de procédure n&apos;est
          encore enregistré pour ce texte.
        </p>
      )}
    </section>
  );
}

export default async function BudgetEtDettePage() {
  const data = await getBudgetData(BUDGET_YEAR);
  // One after the other, not together: the pool holds four connections and each read opens up to
  // three. Both are extras on a page that stands without them, so a failed read hides its block.
  const candidates = await getBudgetCandidates(BUDGET_YEAR).catch(() => []);
  const factChecks = await getThemeFactChecks("ECONOMIE_BUDGET", "all").catch(() => null);
  const newsletterLink = newsletterLinkFor("/comprendre/budget-et-dette", new Date());
  const decisions = allDecisions(data);
  const faq = budgetFaq(data, candidates);
  const motsDuBudget = glossaireTermes(GLOSSAIRE_BUDGET_IDS);
  const url = `${SITE_URL}${ROUTES.budgetEtDette}`;
  const themeHref = `/elections/${PRESIDENTIELLE_2027_SLUG}/themes/${themeToSlug("ECONOMIE_BUDGET")}`;

  return (
    <>
      <div className="container mx-auto px-4 pt-8 pb-4 max-w-4xl">
        <Breadcrumb
          items={[{ label: "Parlement", href: ROUTES.parlement }, { label: "Budget et dette" }]}
        />
        <CollectionPageJsonLd
          name={pageTitle(data)}
          description={pageDescription(data)}
          url={url}
          numberOfItems={data.total}
          dateModified={latestBudgetDecisionDate(data)?.toISOString().slice(0, 10)}
        />
        <FAQJsonLd questions={faq} />
        <ItemListJsonLd
          name={`Votes structurants du budget ${BUDGET_YEAR}`}
          url={url}
          itemKind="page"
          items={decisions.map((d) => ({
            name: `${BUDGET_TEXTE_LABELS[d.texte]} ${BUDGET_YEAR}, ${budgetEtapeLabel(d).toLowerCase()}, ${CHAMBER_LABELS[d.chamber]}, ${formatDate(d.votingDate)}`,
            url: `${SITE_URL}${ROUTES.voteDetail(d.slug)}`,
          }))}
        />

        <h1 className="text-3xl font-display font-extrabold tracking-tight mb-3">
          Budget {BUDGET_YEAR} et dette publique
        </h1>
        <p className="text-muted-foreground max-w-2xl">
          La dette publique atteint {PUBLIC_DEBT.value}, soit {PUBLIC_DEBT_RATIO.value},{" "}
          {PUBLIC_DEBT.period.toLowerCase()} selon l&apos;Insee. Chaque automne, le Parlement vote
          deux textes qui fixent les recettes et les dépenses de l&apos;année suivante : le budget
          de l&apos;État et celui de la Sécurité sociale.
          {data.total > 0 &&
            ` Cette page suit les ${decisionCountLabel(data.total)} du budget ${BUDGET_YEAR} : qui a voté quoi à l'Assemblée nationale et au Sénat, et le vote des candidats à la présidentielle 2027 qui siègent au Parlement.`}
        </p>
      </div>
      {/* Direct child of the page: a wrapper of its own height would stop it from sticking. */}
      <TerritoireOnglets onglets={ONGLETS} />
      <div className="container mx-auto px-4 pb-8 max-w-4xl">
        <section aria-labelledby="dette" className="mt-6">
          <h2 id="dette" className="text-2xl font-display font-bold mb-3 scroll-mt-32">
            La dette publique aujourd&apos;hui
          </h2>
          <ul className="grid grid-cols-2 gap-3">
            <FigureCard figure={PUBLIC_DEBT} />
            <FigureCard figure={PUBLIC_DEBT_RATIO} />
          </ul>
          <DebtBreakdown />
          <p className="mt-3 text-sm text-muted-foreground">
            La dette publique, au sens du traité de Maastricht, additionne les dettes de toutes les
            administrations publiques. La loi de finances ne porte que sur le budget de l&apos;État,
            la loi de financement de la sécurité sociale sur celui de la Sécurité sociale. Les
            collectivités locales votent chacune leur propre budget.
          </p>
          <p className="text-sm">
            <a
              href={PUBLIC_DEBT.source.url}
              target="_blank"
              rel="noopener noreferrer"
              className={EXTERNAL_LINK_CLASS}
            >
              Source : {PUBLIC_DEBT.source.label}, {formatIsoDate(PUBLIC_DEBT.source.publishedOn)}{" "}
              (nouvel onglet)
            </a>
          </p>
        </section>

        <section aria-labelledby="previsions" className="mt-10">
          <h2 id="previsions" className="text-2xl font-display font-bold mb-2 scroll-mt-32">
            Ce que prévoit le Gouvernement
          </h2>
          <p className="text-sm text-muted-foreground mb-3 max-w-2xl">
            Ces chiffres sont des prévisions du Gouvernement, présentées avec le budget{" "}
            {BUDGET_YEAR}. Ce ne sont pas des résultats : ils dépendent de la croissance, des taux
            d&apos;intérêt et du texte finalement adopté. Le Haut Conseil des finances publiques,
            organisme indépendant placé auprès de la Cour des comptes, rend un avis sur leur
            vraisemblance.
          </p>
          <ul className="grid grid-cols-2 gap-3">
            {BUDGET_FORECASTS.map((f) => (
              <FigureCard key={f.id} figure={f} />
            ))}
          </ul>
          {BUDGET_FORECASTS[0] && (
            <p className="text-sm">
              <a
                href={BUDGET_FORECASTS[0].source.url}
                target="_blank"
                rel="noopener noreferrer"
                className={EXTERNAL_LINK_CLASS}
              >
                Source et avis complet : {BUDGET_FORECASTS[0].source.label},{" "}
                {formatIsoDate(BUDGET_FORECASTS[0].source.publishedOn)} (PDF, nouvel onglet)
              </a>
            </p>
          )}
        </section>

        <section aria-labelledby="votes" className="mt-10">
          <h2 id="votes" className="text-2xl font-display font-bold mb-2 scroll-mt-32">
            Les votes du budget {BUDGET_YEAR}
          </h2>
          <p className="text-sm text-muted-foreground max-w-2xl">
            Un vote dans une chambre n&apos;est pas une loi : un texte rejeté ou adopté par
            l&apos;Assemblée nationale ou par le Sénat poursuit son parcours tant qu&apos;il
            n&apos;est pas définitivement adopté, puis promulgué. Le dernier vote de chaque texte
            est affiché, les précédents se déplient.
          </p>
          <NewsletterPageLink link={newsletterLink} placement="budget" />
          {data.textes.map((t) => (
            <TexteSection key={t.texte} texte={t} />
          ))}
        </section>

        <BudgetCandidates year={BUDGET_YEAR} candidates={candidates} />

        {factChecks && (
          <ThemeFactChecks
            id="fact-checks"
            title="Déclarations vérifiées sur les finances publiques"
            data={factChecks}
            className="mt-10"
            intro={`${factChecks.total.toLocaleString("fr-FR")} déclarations classées dans le thème « Économie et budget » ont été vérifiées par des rédactions. Voici les plus récentes.`}
          />
        )}

        <section id="questions" aria-labelledby="questions-titre" className="mt-10 scroll-mt-32">
          <ChapterHeading
            icon={CircleHelp}
            id="questions-titre"
            title="Budget et dette en questions"
          />
          <dl className="mt-3 space-y-3">
            {faq.map((entry) => (
              <div key={entry.question} className="rounded-lg border bg-card p-4">
                <dt className="font-display text-base font-bold">{entry.question}</dt>
                <dd className="mt-1 text-sm leading-relaxed">{entry.answer}</dd>
              </div>
            ))}
          </dl>
          <ContextBlock
            icon={BookOpen}
            title="Les mots du budget"
            titleId="mots-du-budget"
            as="h3"
            className="mt-4"
          >
            <dl className="space-y-3 text-sm">
              {motsDuBudget.map((t) => (
                <div key={t.id}>
                  <dt className="font-semibold">{t.terme}</dt>
                  <dd className="text-muted-foreground-strong">{t.definition}</dd>
                </div>
              ))}
            </dl>
            <ActionLink href={ROUTES.glossaire} className="mt-2">
              Tous les mots du Parlement
            </ActionLink>
          </ContextBlock>
        </section>

        <section
          aria-labelledby="methode"
          className="mt-10 rounded-lg border bg-muted/30 p-4 text-sm scroll-mt-32"
        >
          <h2 id="methode" className="font-semibold mb-2">
            Ce que montre cette page, et ce qu&apos;elle ne dit pas
          </h2>
          <ul className="space-y-2 list-disc pl-5">
            <li>
              Les votes retenus suivent une seule règle, identique pour les deux chambres et pour
              tous les groupes : les votes sur une partie du texte, sur son ensemble, et sur les
              motions de procédure qui proposent de l&apos;écarter. Les votes sur les amendements et
              les articles se trouvent dans le dossier législatif de chaque texte.
            </li>
            <li>
              Les décomptes et les résultats sont ceux publiés par l&apos;Assemblée nationale et le
              Sénat. Poligraph ne calcule aucun score et n&apos;attribue aucune intention à un vote.
            </li>
            <li>
              Aucun lien de cause à effet n&apos;est établi ici entre un vote et le niveau de la
              dette : la dette résulte des budgets de nombreuses années, de la croissance et des
              taux d&apos;intérêt.
            </li>
            <li>
              Chaque chiffre porte sa date, son auteur et sa source. Une prévision est toujours
              signalée comme telle.
            </li>
          </ul>
          <details className="group mt-3">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold text-link [&::-webkit-details-marker]:hidden">
              Les sources de cette page
              <ChevronDown
                className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                aria-hidden="true"
              />
            </summary>
            <ul>
              {[
                ...PUBLIC_FINANCE_SOURCES.map((s) => ({ label: s.label, url: s.url })),
                ...adoptionSources(data),
                ...BUDGET_PROCEDURE_SOURCES,
              ].map((s) => (
                <li key={s.url}>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={EXTERNAL_LINK_CLASS}
                  >
                    {s.label} (nouvel onglet)
                  </a>
                </li>
              ))}
            </ul>
          </details>
          <h3 className="font-semibold mt-2">Pour aller plus loin</h3>
          <ul className="mt-1">
            <li>
              <ActionLink href={themeHref}>
                Économie et budget : les mesures des candidats à la présidentielle 2027
              </ActionLink>
            </li>
            <li>
              <ActionLink href={PRESIDENTIAL_DECLARED_AMOUNTS_PATH}>
                Les montants en euros annoncés par les candidats, mesure par mesure
              </ActionLink>
            </li>
            <li>
              <ActionLink href={ROUTES.motionsDeCensure}>
                Les motions de censure à l&apos;Assemblée nationale, vote par vote
              </ActionLink>
            </li>
            <li>
              <ActionLink href={presidentialReaderGuidePath("article-49-3")}>
                Le 49.3 : définition, motions de censure et chiffres
              </ActionLink>
            </li>
            <li>
              <ActionLink href={ROUTES.parcoursLegislatif}>
                Le parcours d&apos;une loi, étape par étape
              </ActionLink>
            </li>
          </ul>
        </section>
      </div>
    </>
  );
}
