import { Metadata } from "next";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { getSlappAffairs, getSlappStats } from "@/lib/data/slapp";
import { SLAPP_DECREE_FR, SLAPP_DIRECTIVE_EU, type SlappCriteriaPayload } from "@/config/slapp";
import { SlappStatsChart } from "@/components/slapp/SlappStatsChart";
import { CollectionPageJsonLd } from "@/components/seo/JsonLd";
import { SITE_URL } from "@/config/site";

const PAGE_TITLE = "Procédures-bâillons en France";
const PAGE_DESCRIPTION =
  "Les procédures closes qu'un juge ou un tiers nommé a qualifiées de procédures-bâillons, avec leur source, et ce que prévoit la loi depuis le décret du 30 avril 2026.";

export async function generateMetadata(): Promise<Metadata> {
  const stats = await getSlappStats();
  return {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    // An empty catalogue has nothing to send a reader to: out of the index until a case is public.
    robots: stats.total === 0 ? { index: false, follow: true } : undefined,
    alternates: { canonical: "/procedures-baillons" },
  };
}

// The admin qualification purges the "slapp" tag: this is only a backstop.
export const revalidate = 86400;

/** « qualifiée de procédure-bâillon par [source] »: the qualification is always someone else's. */
function qualifiedBy(criteria: unknown): { name: string; url: string } | null {
  const external = (criteria as SlappCriteriaPayload | null)?.externalQualification;
  if (!external?.qualifierName || !external.source) return null;
  return { name: external.qualifierName, url: external.source };
}

export default async function ProceduresBaillonsPage() {
  const [affairs, stats] = await Promise.all([getSlappAffairs({ limit: 100 }), getSlappStats()]);

  return (
    <div className="container mx-auto max-w-4xl px-4 py-8">
      <CollectionPageJsonLd
        name={PAGE_TITLE}
        description={PAGE_DESCRIPTION}
        url={`${SITE_URL}/procedures-baillons`}
        numberOfItems={stats.total}
      />
      <header className="mb-8">
        <div className="mb-3 flex items-center gap-3">
          <ShieldAlert className="h-7 w-7 text-amber-700" aria-hidden="true" />
          <h1 className="font-display text-3xl font-extrabold tracking-tight">{PAGE_TITLE}</h1>
        </div>
        <p className="text-lg leading-relaxed text-muted-foreground-strong">
          Une procédure-bâillon est une action en justice manifestement infondée ou abusive, engagée
          pour dissuader quelqu{"'"}un de participer au débat public. Poligraph ne qualifie jamais
          lui-même une procédure : il recense celles qu{"'"}un juge ou un tiers nommé a qualifiées.
        </p>
      </header>

      <section className="mb-10">
        <h2 className="mb-6 text-2xl font-bold">Cas répertoriés</h2>
        {affairs.length === 0 ? (
          <p className="rounded-lg border bg-card p-4 text-muted-foreground-strong">
            Aucun cas publié pour le moment.
          </p>
        ) : (
          <>
            <ul className="space-y-3">
              {affairs.map((affair) => {
                const qualifier = qualifiedBy(affair.slappCriteria);
                return (
                  <li key={affair.id}>
                    <Card>
                      <CardContent className="pt-6">
                        <Link
                          href={`/affaires/${affair.slug}`}
                          className="block transition-colors hover:text-primary"
                        >
                          <h3 className="font-semibold">{affair.title}</h3>
                          <p className="mt-1 text-sm text-muted-foreground-strong">
                            {affair.politician.firstName} {affair.politician.lastName}
                          </p>
                        </Link>
                        {qualifier && (
                          <p className="mt-2 text-sm text-muted-foreground-strong">
                            Qualifiée de procédure-bâillon par{" "}
                            <a
                              href={qualifier.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="link-inline"
                            >
                              {qualifier.name}
                              <span className="sr-only"> (ouvre un nouvel onglet)</span>
                            </a>
                            .
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  </li>
                );
              })}
            </ul>
            <div className="mt-4 rounded-lg border bg-card p-4">
              <p className="mb-3 text-sm text-muted-foreground-strong">
                Répartition par issue, {stats.total} cas
              </p>
              <SlappStatsChart byStatus={stats.byStatus} />
            </div>
          </>
        )}
      </section>

      <section className="mb-10">
        <h2 className="mb-3 text-2xl font-bold">Ce que dit la loi</h2>
        <div className="space-y-3 leading-relaxed text-muted-foreground-strong">
          <p>
            Depuis le 7 mai 2026, le{" "}
            <a
              href={SLAPP_DECREE_FR.url}
              target="_blank"
              rel="noopener noreferrer"
              className="link-inline"
            >
              décret n° {SLAPP_DECREE_FR.identifier} du 30 avril 2026
              <span className="sr-only"> (ouvre un nouvel onglet)</span>
            </a>{" "}
            permet au juge civil d{"'"}écarter rapidement une procédure-bâillon et d{"'"}en faire
            supporter les frais à celui qui l{"'"}a engagée ({SLAPP_DECREE_FR.articles}). Il
            transpose la{" "}
            <a
              href={SLAPP_DIRECTIVE_EU.url}
              target="_blank"
              rel="noopener noreferrer"
              className="link-inline"
            >
              {SLAPP_DIRECTIVE_EU.shortName} {SLAPP_DIRECTIVE_EU.identifier}
              <span className="sr-only"> (ouvre un nouvel onglet)</span>
            </a>
            .
          </p>
          <p>
            Ces règles valent devant le juge civil. La diffamation poursuivie devant le juge pénal,
            sous la loi du 29 juillet 1881, n{"'"}est pas concernée.
          </p>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-2xl font-bold">Comment un cas entre ici</h2>
        <ul className="list-disc space-y-2 pl-5 leading-relaxed text-muted-foreground-strong">
          <li>
            Un juge, ou un tiers nommé (organisation de défense de la liberté de la presse, syndicat
            de journalistes, coalition contre les procédures-bâillons), a qualifié publiquement la
            procédure de bâillon. La source est citée sur chaque cas.
          </li>
          <li>
            La procédure est close : une affaire en cours n{"'"}est jamais publiée, même qualifiée
            par un tiers.
          </li>
          <li>
            L{"'"}asymétrie entre les parties, l{"'"}intérêt général du sujet, la disproportion des
            demandes et l{"'"}issue documentent le cas ; seuls, ils ne suffisent jamais.
          </li>
        </ul>
      </section>
    </div>
  );
}
