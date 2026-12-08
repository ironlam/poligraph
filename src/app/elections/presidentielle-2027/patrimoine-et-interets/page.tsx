import type { Metadata } from "next";
import { unpublishedLabel } from "@/lib/declarations/declaration-links";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Info } from "lucide-react";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { ContextBlock } from "@/components/ui/ContextBlock";
import { DatasetJsonLd } from "@/components/seo/JsonLd";
import { SITE_URL } from "@/config/site";
import {
  getPresidentialHatvpDeclarations,
  type CandidateDeclarationsRow,
} from "@/lib/data/presidential-hatvp-declarations";
import {
  declarationsPageDescription,
  HATVP_PRESIDENTIAL_2022_DATASET_URL,
  HATVP_PRESIDENTIAL_ROLE_URL,
  PRESIDENTIAL_2027_DECLARATIONS_DEADLINE,
  PRESIDENTIAL_2027_FIRST_ROUND,
  PRESIDENTIAL_HATVP_DECLARATIONS_PATH,
  type CandidateDeclarationLine,
  type CandidatePendingLine,
} from "@/lib/presidentielle/hatvp-declarations";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";
import { formatDate } from "@/lib/utils";

// ISR: 24h backstop. The HATVP sync purges "declarations", a candidacy edit its election tag.
export const revalidate = 86400;

const BASE_PATH = `/elections/${PRESIDENTIELLE_2027_SLUG}`;
const PAGE_TITLE = "Patrimoine et intérêts des candidats à la présidentielle 2027";

const TEXT_LINK_CLASS =
  "inline-flex min-h-11 items-center text-primary underline underline-offset-2 hover:no-underline";
const ROW_LINK_CLASS = "link-inline inline-flex min-h-11 items-center text-sm font-bold";

export async function generateMetadata(): Promise<Metadata> {
  const data = await getPresidentialHatvpDeclarations(PRESIDENTIELLE_2027_SLUG);
  return {
    title: PAGE_TITLE,
    description: data === null ? undefined : declarationsPageDescription(data.totals),
    // Nothing to read without a candidacy: out of the index until the field is published.
    robots:
      data === null || data.totals.candidacies === 0 ? { index: false, follow: true } : undefined,
    alternates: { canonical: PRESIDENTIAL_HATVP_DECLARATIONS_PATH },
  };
}

function plural(count: number, singular: string, pluralForm: string): string {
  return count > 1 ? pluralForm : singular;
}

function DeclarationLine({
  line,
  candidateName,
}: {
  line: CandidateDeclarationLine;
  candidateName: string;
}) {
  const text = `${line.label} ${line.year}`;
  if (line.unpublishedAt) {
    // Kept and dated: it was public, the HATVP has since withdrawn it. No link to a gone document.
    return (
      <li className="flex min-h-11 flex-wrap items-center gap-x-2 text-sm">
        <span className="font-semibold">{text}</span>
        <span className="text-muted-foreground-strong">{unpublishedLabel(line.unpublishedAt)}</span>
      </li>
    );
  }
  if (line.url === null) {
    // No link, by rule: the document is not published online (see the method block).
    return (
      <li className="flex min-h-11 flex-wrap items-center gap-x-2 text-sm">
        <span className="font-semibold">{text}</span>
        <span className="text-muted-foreground-strong">document non publié en ligne</span>
      </li>
    );
  }
  return (
    <li>
      <a
        href={line.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${text}, ${candidateName}, document de la HATVP, nouvel onglet`}
        className={ROW_LINK_CLASS}
      >
        {text}
      </a>
    </li>
  );
}

function PendingLine({ line }: { line: CandidatePendingLine }) {
  // A deposit date and the HATVP's own wording, nothing else: there is no document to open yet.
  return (
    <li className="flex min-h-11 flex-wrap items-center gap-x-2 text-sm">
      <span className="font-semibold">{line.label}</span>
      <span className="text-muted-foreground-strong">
        déposée le {formatDate(line.depositedAt)}, publication à venir
      </span>
    </li>
  );
}

function CandidateRow({ candidate }: { candidate: CandidateDeclarationsRow }) {
  const headingId = `declarations-${candidate.candidacyId}`;
  const lines = [...candidate.interests, ...candidate.assets];
  return (
    <li>
      <article
        aria-labelledby={headingId}
        id={candidate.slug ?? undefined}
        className="h-full scroll-mt-20 rounded-2xl border bg-card p-4 md:p-5"
      >
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-1 h-10 w-1.5 shrink-0 rounded-full bg-primary"
            style={candidate.accentColor ? { backgroundColor: candidate.accentColor } : undefined}
          />
          <div className="min-w-0">
            <h3 id={headingId} className="font-display text-lg font-extrabold">
              {candidate.slug ? (
                <Link
                  href={`${BASE_PATH}/candidats/${candidate.slug}`}
                  prefetch={false}
                  className="hover:underline"
                >
                  {candidate.name}
                </Link>
              ) : (
                candidate.name
              )}
            </h3>
            {candidate.partyLabel && (
              <p className="text-sm text-muted-foreground-strong">{candidate.partyLabel}</p>
            )}
          </div>
        </div>

        <p className="mt-3 text-xs font-bold uppercase tracking-wide text-muted-foreground-strong">
          Déclarations à la HATVP
        </p>
        {lines.length === 0 && candidate.pending.length === 0 ? (
          <p className="mt-1 text-sm">
            Aucune déclaration en ligne sur le site de la HATVP à ce jour.
          </p>
        ) : (
          <>
            {lines.length > 0 && (
              <ul className="mt-1 flex flex-wrap gap-x-4">
                {lines.map((line) => (
                  <DeclarationLine key={line.id} line={line} candidateName={candidate.name} />
                ))}
              </ul>
            )}
            {candidate.pending.length > 0 && (
              <ul className="mt-1">
                {candidate.pending.map((line) => (
                  <PendingLine key={line.type} line={line} />
                ))}
              </ul>
            )}
            {candidate.hatvpUrl && (
              <a
                href={candidate.hatvpUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Page de ${candidate.name} sur le site de la HATVP, nouvel onglet`}
                className={`${TEXT_LINK_CLASS} text-sm`}
              >
                Sa page sur le site de la HATVP
              </a>
            )}
          </>
        )}

        <p className="mt-3 text-xs font-bold uppercase tracking-wide text-muted-foreground-strong">
          Obligations liées aux mandats en cours
        </p>
        {candidate.obligations.length === 0 ? (
          <p className="mt-1 text-sm">
            Aucun mandat en cours recensé par Poligraph n{"'"}impose à lui seul une déclaration.
          </p>
        ) : (
          <ul className="mt-1 space-y-1 text-sm leading-relaxed">
            {candidate.obligations.map((obligation) => (
              <li key={obligation.label}>
                En tant que {obligation.label}
                {obligation.condition && `, ${obligation.condition}`} : déclaration d{"'"}intérêts
                publiée en ligne, {obligation.assetsLabel}.
              </li>
            ))}
          </ul>
        )}
      </article>
    </li>
  );
}

export default async function PresidentialHatvpDeclarationsPage() {
  const data = await getPresidentialHatvpDeclarations(PRESIDENTIELLE_2027_SLUG);
  if (data === null) notFound();
  const { candidates, totals } = data;
  const description = declarationsPageDescription(totals);

  return (
    <div className="container mx-auto space-y-6 px-4 pb-10 pt-4 md:space-y-8">
      <DatasetJsonLd
        name={PAGE_TITLE}
        description={description}
        url={`${SITE_URL}${PRESIDENTIAL_HATVP_DECLARATIONS_PATH}`}
        dateModified={data.lastUpdatedAt?.toISOString()}
        source={{
          name: "Déclarations publiées par la HATVP (open data)",
          description:
            "Liste des déclarations et appréciations publiées (CSV) et contenu des déclarations publiées (XML) par la Haute Autorité pour la transparence de la vie publique.",
          url: "https://www.hatvp.fr/open-data/",
          creator: {
            name: "Haute Autorité pour la transparence de la vie publique",
            url: "https://www.hatvp.fr",
          },
          license: "https://www.etalab.gouv.fr/licence-ouverte-open-licence",
        }}
      />
      <Breadcrumb
        items={[
          { label: "Élections", href: "/elections" },
          { label: "Présidentielle 2027", href: BASE_PATH },
          { label: "Patrimoine et intérêts" },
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
          Pour chaque candidature, les déclarations que la Haute Autorité pour la transparence de la
          vie publique (HATVP) a publiées, avec leur lien officiel, et ce que les mandats en cours
          obligent à déclarer.
        </p>
      </header>

      {/* Above the list on every screen size: the calendar and the rule that removes some links. */}
      <ContextBlock
        icon={Info}
        title="Comment lire cette page"
        titleId="declarations-lecture"
        className="max-w-3xl"
      >
        <ul className="space-y-2 text-sm leading-relaxed">
          <li>
            <strong>Le calendrier officiel.</strong> Chaque candidat dépose une déclaration de
            situation patrimoniale et une déclaration d{"'"}intérêts et d{"'"}activités. La HATVP
            les publie, sans les contrôler, au moins quinze jours avant le premier tour du{" "}
            {formatDate(PRESIDENTIAL_2027_FIRST_ROUND)}, soit le{" "}
            {formatDate(PRESIDENTIAL_2027_DECLARATIONS_DEADLINE)} au plus tard.{" "}
            <a
              href={HATVP_PRESIDENTIAL_ROLE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="link-inline font-semibold"
            >
              Source : HATVP
            </a>
            .
          </li>
          <li>
            <strong>D{"'"}ici là, les déclarations des mandats.</strong> Cette page liste les
            déclarations déjà publiées au titre d{"'"}un mandat ou d{"'"}une fonction. Une
            candidature sans mandat soumis à déclaration n{"'"}en a aucune, et ce n{"'"}est pas un
            manquement.
          </li>
          <li>
            <strong>Une absence décrit le site de la HATVP, pas la personne.</strong> La HATVP
            retire de son site les déclarations d{"'"}un mandat terminé. Les déclarations des
            candidats à la présidentielle de 2022 n{"'"}étaient publiques que jusqu{"'"}à la
            proclamation des résultats : seules celles de la personne élue restent en ligne.
            Poligraph ne les republie pas.{" "}
            <a
              href={HATVP_PRESIDENTIAL_2022_DATASET_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="link-inline font-semibold"
            >
              Source : HATVP sur data.gouv.fr
            </a>
            .
          </li>
          <li>
            <strong>Déposée ne veut pas dire publiée.</strong> Quand la HATVP indique qu{"'"}une
            déclaration est déposée et que sa publication est à venir, la page reprend cette mention
            avec la date de dépôt, sans document ni contenu. Elle n{"'"}est pas comptée parmi les
            déclarations publiées.
          </li>
          <li>
            <strong>Le patrimoine des parlementaires ne se lit qu{"'"}en préfecture.</strong> La
            déclaration de patrimoine d{"'"}un député, d{"'"}un sénateur ou d{"'"}un député européen
            n{"'"}est pas publiée en ligne et son contenu ne peut pas être divulgué (code électoral,
            article LO 135-2). Poligraph en signale l{"'"}existence, sans lien ni contenu.
          </li>
          <li>
            <strong>Ni montant ni classement.</strong> Aucun chiffre de presse n{"'"}est repris ici.
            Les candidatures sont listées par ordre alphabétique, avec le même gabarit pour toutes.
          </li>
        </ul>
      </ContextBlock>

      <section aria-labelledby="declarations-liste" className="space-y-4">
        <div className="space-y-1">
          <h2 id="declarations-liste" className="font-display text-xl font-bold md:text-2xl">
            {totals.declarations}{" "}
            {plural(totals.declarations, "déclaration publiée", "déclarations publiées")} pour{" "}
            {totals.withDeclaration} {plural(totals.withDeclaration, "candidature", "candidatures")}{" "}
            sur {totals.candidacies}
          </h2>
          <p className="text-sm text-muted-foreground">
            Candidatures en cours, par ordre alphabétique.
          </p>
        </div>
        {candidates.length === 0 ? (
          <p className="rounded-2xl border border-border bg-card p-6 text-sm">
            Aucune candidature publiée pour le moment.
          </p>
        ) : (
          <ul className="grid gap-4 lg:grid-cols-2">
            {candidates.map((candidate) => (
              <CandidateRow key={candidate.candidacyId} candidate={candidate} />
            ))}
          </ul>
        )}
      </section>

      <footer className="max-w-3xl space-y-1 border-t border-border pt-3 text-sm text-muted-foreground">
        <p>
          Source : données ouvertes de la HATVP
          {data.lastUpdatedAt && <>, dernière mise à jour le {formatDate(data.lastUpdatedAt)}</>}.
          Les candidatures retirées ne figurent pas sur cette page. La HATVP retire certaines
          déclarations de son site après la fin d{"'"}un mandat.
        </p>
        <ul className="flex flex-wrap gap-x-4">
          <li>
            <Link href="/declarations-et-patrimoine" prefetch={false} className={TEXT_LINK_CLASS}>
              Toutes les déclarations HATVP
            </Link>
          </li>
          <li>
            <Link href={`${BASE_PATH}/candidats`} prefetch={false} className={TEXT_LINK_CLASS}>
              Toutes les candidatures
            </Link>
          </li>
          <li>
            <Link href="/methodologie" prefetch={false} className={TEXT_LINK_CLASS}>
              Méthodologie
            </Link>
          </li>
        </ul>
      </footer>
    </div>
  );
}
