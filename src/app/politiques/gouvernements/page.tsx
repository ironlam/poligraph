import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Users } from "lucide-react";
import { PRESIDENCIES, presidencyOfGovernment } from "@/config/presidencies";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Button } from "@/components/ui/button";
import { MissingData } from "@/components/ui/MissingData";
import { AffairItemListJsonLd } from "@/components/seo/JsonLd";
import { SITE_URL } from "@/config/site";
import { CoverageSummary } from "@/components/governments/CoverageSummary";
import { GovernmentBadges } from "@/components/governments/GovernmentBadges";
import { PolitiquesLocalNav } from "@/components/governments/PolitiquesLocalNav";
import { PoliticianAvatar } from "@/components/politicians/PoliticianAvatar";
import {
  governmentPeriod,
  isPartial,
  participantsLabel,
  plural,
} from "@/components/governments/format";
import { groupVisible } from "@/components/governments/view";
import {
  getGovernmentEpisodesFor,
  getPublishedGovernments,
  type GovernmentEpisodesData,
} from "@/lib/data/governments";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { compositionAt } from "@/lib/governments/composition";
import type { PublishedGovernment } from "@/lib/governments/mapping";
import { membersCoverage } from "@/lib/governments/members";
import { MAX_QUERY_LENGTH } from "@/lib/governments/params";
import { normalizeText } from "@/lib/name-matching";
import { GOUVERNEMENTS_LISTING_FILTER_KEYS } from "@/lib/seo/listing-filters";
import { hasActiveListingFilter, listingRobotsMetadata } from "@/lib/seo/listing-robots";
import { openGraph, SEGMENT_IMAGE_FILE } from "@/lib/seo/open-graph";

const PATH = "/politiques/gouvernements";

type SearchParams = Record<string, string | string[] | undefined>;

interface PageProps {
  searchParams: Promise<SearchParams>;
}

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const sp = await searchParams;
  const params = Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, first(v)]));
  const title = "Gouvernements français : composition et ministres";
  const description =
    "Composition de chaque gouvernement publié : qui a exercé quelle fonction et à quelles dates, avec les actes officiels qui l'établissent.";
  return {
    title,
    description,
    alternates: { canonical: PATH },
    openGraph: openGraph({
      title: `${title} | Poligraph`,
      description,
      url: PATH,
      images: SEGMENT_IMAGE_FILE,
    }),
    twitter: { card: "summary_large_image", title, description },
    ...listingRobotsMetadata(hasActiveListingFilter(params, GOUVERNEMENTS_LISTING_FILTER_KEYS)),
  };
}

const OTHER_GROUP = { slug: "autres", heading: "Autres gouvernements", name: "Autres" };

/** Presidency group of a government; never expected outside one, kept visible if it happens. */
function groupOf(g: PublishedGovernment) {
  return presidencyOfGovernment(g) ?? OTHER_GROUP;
}

/**
 * Complement for the government in office: people present in an established way at the date
 * the composition is documented to. Hidden people are left out, hence « au moins » when any.
 */
function presentLine(g: PublishedGovernment, data: GovernmentEpisodesData): string | null {
  if (g.endedAt || !g.compositionVerifiedAt) return null;
  const result = compositionAt(g, data.episodes, g.compositionVerifiedAt);
  if (result.status !== "ok") return null;
  const byId = new Map(data.episodes.map((e) => [e.membershipId, e]));
  const n = groupVisible(
    [...result.byCategory.established, ...result.byCategory.currentAffairs],
    byId,
    data.people
  ).length;
  const count = plural(n, "présente", "présentes");
  // « à cette date » : the date of the « composition vérifiée au … » badge just above.
  return `dont ${isPartial(g) ? `au moins ${count}` : count} à cette date`;
}

export default async function GouvernementsPage({ searchParams }: PageProps) {
  if (!(await isFeatureEnabled("gouvernements"))) notFound();

  const sp = await searchParams;
  const govs = await getPublishedGovernments();
  // Only the government in office shows a « présentes » count: read its functions alone.
  const inOffice = govs.filter((g) => !g.endedAt && g.compositionVerifiedAt);
  const inOfficeData = new Map(
    await Promise.all(
      inOffice.map(async (g) => [g.id, await getGovernmentEpisodesFor(g.id)] as const)
    )
  );

  const q = first(sp.q).trim().slice(0, MAX_QUERY_LENGTH);
  // Presidencies with at least one published government, most recent first. The former `annee`
  // parameter stays a noindex filter key but is ignored here.
  const presidencies = PRESIDENCIES.filter((p) =>
    govs.some((g) => presidencyOfGovernment(g)?.slug === p.slug)
  ).reverse();
  const presidence = presidencies.some((p) => p.slug === first(sp.presidence))
    ? first(sp.presidence)
    : "";

  const needle = normalizeText(q);
  const filtered = govs
    .filter((g) => !presidence || presidencyOfGovernment(g)?.slug === presidence)
    .filter(
      (g) => !needle || normalizeText(`${g.name} ${g.primeMinister.fullName}`).includes(needle)
    )
    .reverse();

  const groups = new Map<
    string,
    { slug: string; heading: string; name: string; list: typeof filtered }
  >();
  for (const g of filtered) {
    const { slug, heading, name } = groupOf(g);
    const group = groups.get(slug) ?? { slug, heading, name, list: [] };
    group.list.push(g);
    groups.set(slug, group);
  }

  return (
    <>
      {filtered.length > 0 && (
        <AffairItemListJsonLd
          name="Gouvernements"
          items={filtered.map((g) => ({ name: g.name, url: `${SITE_URL}${PATH}/${g.slug}` }))}
        />
      )}
      <PolitiquesLocalNav current="gouvernements" />
      {/* Below `sm` the trail's only step, back to /politiques, repeats the « Personnes » tab right
          above it: the tabs carry the navigation there. Kept in the HTML for the JSON-LD. */}
      <div className="max-sm:hidden">
        <Breadcrumb
          items={[
            { label: "Politiques", href: "/politiques" },
            { label: "Gouvernements", href: PATH },
          ]}
        />
      </div>
      <div className="container mx-auto flex flex-col gap-6 px-4 pb-10 pt-4">
        <div className="max-w-2xl">
          <h1 className="text-balance font-display text-3xl font-extrabold tracking-tight md:text-4xl">
            Gouvernements
          </h1>
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            Qui a exercé quelle fonction, dans quel gouvernement, avec les actes officiels qui
            l&apos;établissent.
          </p>
        </div>

        <CoverageSummary govs={govs} coverage={membersCoverage(govs)} />

        <Link
          href={`${PATH}/membres`}
          className="flex items-center justify-between gap-4 rounded-2xl bg-primary p-5 text-primary-foreground hover:bg-primary/90"
        >
          <span>
            <span className="block font-display text-lg font-bold">Membres des gouvernements</span>
            <span className="mt-1 block text-[13px] opacity-90">
              Personnes distinctes et fonctions regroupées par gouvernement. Filtrez par période,
              gouvernement ou fonction.
            </span>
          </span>
          <ArrowRight className="size-5 shrink-0" aria-hidden="true" />
        </Link>

        <form
          role="search"
          aria-label="Filtrer les gouvernements"
          method="get"
          action={PATH}
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <div className="flex flex-1 flex-col gap-1">
            <label htmlFor="gouv-q" className="text-sm font-medium">
              Rechercher
            </label>
            <input
              id="gouv-q"
              type="search"
              name="q"
              defaultValue={q}
              maxLength={MAX_QUERY_LENGTH}
              placeholder="Nom du gouvernement ou du Premier ministre"
              className="h-11 rounded-[10px] border border-input bg-background px-3 text-sm"
            />
          </div>
          {presidencies.length > 1 && (
            <div className="flex flex-col gap-1 sm:min-w-[220px]">
              <label htmlFor="gouv-presidence" className="text-sm font-medium">
                Présidence
              </label>
              <select
                id="gouv-presidence"
                name="presidence"
                defaultValue={presidence}
                className="h-11 rounded-[10px] border border-input bg-background px-3 text-sm"
              >
                <option value="">Toutes</option>
                {presidencies.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <Button type="submit" className="min-h-11">
            Filtrer
          </Button>
        </form>

        <div className="flex flex-col gap-6">
          {govs.length === 0 ? (
            <MissingData title="Aucun gouvernement publié">
              Les gouvernements seront listés ici dès que leur composition aura été vérifiée.
            </MissingData>
          ) : filtered.length === 0 ? (
            <MissingData title="Aucun résultat pour ces filtres">
              Aucun gouvernement ne correspond à ces filtres.{" "}
              <Link
                href={PATH}
                className="font-bold text-primary underline-offset-4 hover:underline"
              >
                Réinitialiser les filtres
              </Link>
            </MissingData>
          ) : (
            <>
              {groups.size > 1 && (
                <nav id="presidences" aria-label="Aller à une présidence" className="scroll-mt-24">
                  <ul className="flex flex-wrap gap-2">
                    {[...groups.values()].map((group) => (
                      <li key={group.slug}>
                        <a
                          href={`#presidence-${group.slug}`}
                          className="inline-flex min-h-11 items-center rounded-full border bg-card px-4 text-sm font-medium hover:border-primary/40 hover:bg-muted/50"
                        >
                          {group.name}
                        </a>
                      </li>
                    ))}
                  </ul>
                </nav>
              )}
              {[...groups.values()].map((group) => (
                <section
                  key={group.slug}
                  id={`presidence-${group.slug}`}
                  aria-labelledby={`presidence-${group.slug}-titre`}
                  className="flex scroll-mt-24 flex-col gap-3"
                >
                  <h2
                    id={`presidence-${group.slug}-titre`}
                    className="font-display text-xl font-extrabold text-primary md:text-2xl"
                  >
                    {group.heading}
                  </h2>
                  <div className="grid gap-3 md:grid-cols-2">
                    {group.list.map((g) => {
                      const data = inOfficeData.get(g.id);
                      const present = data ? presentLine(g, data) : null;
                      const period = governmentPeriod(g);
                      return (
                        <article
                          key={g.id}
                          className="relative flex gap-4 rounded-2xl border bg-card p-5 transition-colors has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring hover:border-primary/40"
                        >
                          {/* Decorative: the title already names the Prime Minister. Photo only
                              for a published profile (null otherwise), initials as fallback. */}
                          <div aria-hidden="true" className="shrink-0">
                            <PoliticianAvatar
                              photoUrl={g.primeMinister.photoUrl}
                              blobPhotoUrl={g.primeMinister.blobPhotoUrl}
                              fullName={g.primeMinister.fullName}
                              size="sm"
                              className="size-12"
                              fixedPx={48}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h3 className="font-display text-lg font-bold">
                              {/* The link covers the whole card (after:inset-0): one <a> per card. */}
                              <Link
                                href={`${PATH}/${g.slug}`}
                                className="text-foreground underline-offset-4 outline-none after:absolute after:inset-0 after:rounded-2xl after:content-[''] hover:text-primary hover:underline"
                              >
                                {g.name}
                              </Link>
                            </h3>
                            {period && (
                              <p className="mt-1 text-[13px] text-muted-foreground">{period}</p>
                            )}
                            <div className="mt-3 flex flex-wrap items-center gap-3">
                              <GovernmentBadges gov={g} showEnded={false} />
                              <span className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
                                <Users className="size-4 shrink-0" aria-hidden="true" />
                                {participantsLabel(g)}
                                {present && ` · ${present}`}
                              </span>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  {groups.size > 1 && (
                    <a
                      href="#presidences"
                      className="inline-flex min-h-11 items-center self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
                    >
                      Toutes les présidences
                    </a>
                  )}
                </section>
              ))}
            </>
          )}
        </div>

        <p className="text-[12.5px] text-muted-foreground">
          « Personnes ayant participé » compte chaque personne une fois, quel que soit le nombre de
          ses fonctions. « Présentes de façon établie à une date » est un effectif distinct, indiqué
          en complément pour le gouvernement en exercice.
        </p>
      </div>
    </>
  );
}
