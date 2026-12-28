import { Metadata } from "next";
import { NUANCES_2026_SOURCES } from "@/config/nuances-municipales-2026";
import { getDepartmentName, formatDepartment } from "@/config/departments";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import {
  getCommune,
  getCommuneHistorique2020,
  getCommuneHistorique2014,
} from "@/lib/data/municipales";
import { CommuneRadiographie } from "@/components/elections/municipales/CommuneRadiographie";
import { ListCard } from "@/components/elections/municipales/ListCard";
import { toListCardMember } from "@/components/elections/municipales/list-card-member";
import { AlerteCumul } from "@/components/elections/municipales/PoliticianBridge";
import { IncumbentMaireCard } from "@/components/elections/municipales/IncumbentMaireCard";
import { NATIONAL_MANDATE_TYPES } from "@/config/labels";
import { HistoriqueSection } from "@/components/elections/municipales/HistoriqueSection";
import { ResultatsBanner } from "@/components/elections/municipales/ResultatsBanner";
import { ElectionAnnuleeNotice } from "@/components/territoires/ElectionAnnuleeNotice";
import { getCommuneElectionAnnulee } from "@/lib/data/territoire-annulation";
import { CommuneTerritoireLink } from "@/components/elections/municipales/CommuneTerritoireLink";
import { EventJsonLd, GovernmentOrganizationJsonLd } from "@/components/seo/JsonLd";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { SITE_URL } from "@/config/site";
import { communeRobotsMetadata } from "@/lib/seo/commune-robots";
import { missingEntityMetadata } from "@/lib/seo/not-found-metadata";
import { TERRITOIRES_OG_IMAGE } from "@/lib/territoires/og-image";
import { openGraph } from "@/lib/seo/open-graph";

// Rendered per request and kept in Vercel's CDN cache, not in the ISR cache: one page per
// territory, read rarely and mostly by robots. See src/lib/cache/cdn-cache-headers.ts.
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ inseeCode: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { inseeCode } = await params;
  const commune = await getCommune(inseeCode);

  if (!commune) {
    return missingEntityMetadata("Commune non trouvée");
  }

  const { stats } = commune;
  // Commune.departmentName holds the CODE, not the name, so it never reaches a reader.
  const dept = getDepartmentName(commune.departmentCode) ?? commune.departmentCode;
  const title = `Municipales 2026 à ${commune.name} : candidats et listes`;
  // Under 1000 inhabitants the ballot is plurinominal: candidates can declare no list at all and
  // stats.listCount is then 0, which "les 0 listes" would render as a mistake rather than as a
  // fact. Drop the clause instead. Agreement is spelled out for the same reason: most communes
  // field a single list, and "les 1 listes" was shipping on every one of them.
  const plural = (n: number) => (n > 1 ? "s" : "");
  const candidatesPart = `${stats.candidateCount} candidat${plural(stats.candidateCount)}`;
  const description =
    stats.listCount > 0
      ? `Découvrez les ${stats.listCount} liste${plural(stats.listCount)} et ${candidatesPart} aux élections municipales 2026 à ${commune.name} (${dept}).`
      : `Découvrez les ${candidatesPart} aux élections municipales 2026 à ${commune.name} (${dept}).`;

  return {
    title,
    description,
    // Communes under the floor are thin candidate rosters: noindex,follow (issue #385). Not because
    // of panachage, which the 2026 list ballot ended in every commune (see commune-robots.ts).
    ...communeRobotsMetadata(commune.population),
    openGraph: openGraph({
      title,
      description,
      images: [TERRITOIRES_OG_IMAGE],
    }),
    alternates: { canonical: `/elections/municipales-2026/communes/${inseeCode}` },
  };
}

export default async function CommuneDetailPage({ params }: PageProps) {
  const { inseeCode } = await params;
  const commune = await getCommune(inseeCode);
  const historique2020 = await getCommuneHistorique2020(inseeCode);
  const historique2014 = await getCommuneHistorique2014(inseeCode);

  if (!commune) {
    notFound();
  }
  const annulation = await getCommuneElectionAnnulee(commune.id);

  // Commune.departmentName holds the CODE, not the name, so it never reaches a reader.
  const dept = getDepartmentName(commune.departmentCode) ?? commune.departmentCode;

  const communeUrl = `${SITE_URL}/elections/municipales-2026/communes/${commune.id}`;

  return (
    <>
      <GovernmentOrganizationJsonLd
        name={`Commune de ${commune.name}`}
        alternateName={commune.name}
        description={`Informations publiques sur la commune de ${commune.name}, dans le département ${dept}.`}
        address={commune.name}
        url={`${SITE_URL}/elections/municipales-2026/communes/${commune.id}`}
      />
      {commune.round1Date && (
        <EventJsonLd
          name={`Municipales 2026 - ${commune.name}`}
          description={`Élections municipales 2026 à ${commune.name} (${dept})`}
          startDate={commune.round1Date.toISOString()}
          location={commune.name}
          url={communeUrl}
        />
      )}
      <div className="container mx-auto px-4 pt-4 pb-8 max-w-6xl">
        <Breadcrumb
          items={[
            { label: "Élections", href: "/elections" },
            { label: "Municipales 2026", href: "/elections/municipales-2026" },
            { label: commune.name },
          ]}
        />

        {/* Header */}
        <div className="mb-8">
          <h1 className="text-2xl md:text-3xl font-display font-extrabold tracking-tight mb-3">
            Municipales 2026 — {commune.name}
          </h1>
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">{formatDepartment(commune.departmentCode)}</Badge>
            {commune.population != null && (
              <Badge variant="outline">
                {commune.population.toLocaleString("fr-FR")} habitants
              </Badge>
            )}
            {commune.totalSeats != null && (
              <Badge variant="outline">{commune.totalSeats} sièges</Badge>
            )}
          </div>
        </div>

        {annulation?.electionLabel === "Municipales 2026" && (
          <ElectionAnnuleeNotice annulation={annulation} className="mb-6" />
        )}

        {/* Results banner (only if results available) */}
        {commune.hasResults &&
          (() => {
            const electedList = commune.lists.find((l) => l.isElected);
            // For T2: sort by round2Pct to find the leading list
            const topList =
              electedList ||
              (commune.hasT2Results
                ? [...commune.lists].sort((a, b) => (b.round2Pct ?? 0) - (a.round2Pct ?? 0))[0]
                : commune.lists[0]);
            const qualifiedCount = commune.lists.filter((l) => l.round1Qualified).length;
            const round2Passed = commune.round2Date && new Date(commune.round2Date) < new Date();

            return (
              <ResultatsBanner
                topList={
                  topList?.round1Pct != null
                    ? {
                        name: topList.name,
                        leaderName: topList.teteDeListe.candidateName,
                        nuanceLibelle: topList.nuance?.libelle ?? null,
                        round1Pct: topList.round1Pct,
                        round1Votes: topList.round1Votes!,
                        round2Pct: topList.round2Pct,
                        round2Votes: topList.round2Votes,
                        isElected: topList.isElected,
                      }
                    : null
                }
                participation={commune.participation}
                listCount={commune.stats.listCount}
                qualifiedCount={qualifiedCount}
                electionCompleted={!!round2Passed}
                round2Date={
                  !electedList && commune.round2Date && new Date(commune.round2Date) > new Date()
                    ? new Date(commune.round2Date).toLocaleDateString("fr-FR", {
                        day: "numeric",
                        month: "long",
                      })
                    : null
                }
              />
            );
          })()}

        {/* Alerte cumul */}
        {commune.stats.nationalPoliticiansCount > 0 &&
          (() => {
            const nationalSet = new Set<string>(NATIONAL_MANDATE_TYPES);
            const mandateTypes = [
              ...new Set(
                commune.lists
                  .flatMap((l) => l.members)
                  .filter((m) => m.politician?.mandates?.length)
                  .flatMap((m) => m.politician!.mandates.map((md) => md.type))
                  .filter((t) => nationalSet.has(t))
              ),
            ];
            return (
              <div className="mb-6">
                <AlerteCumul
                  count={commune.stats.nationalPoliticiansCount}
                  mandateTypes={mandateTypes}
                />
              </div>
            );
          })()}

        {/* Incumbent mayor */}
        {commune.incumbentMaire &&
          (() => {
            const round2Passed = commune.round2Date && new Date(commune.round2Date) < new Date();
            return (
              <div className="mb-6">
                <IncumbentMaireCard
                  maire={commune.incumbentMaire.maire}
                  isRunningAgain={commune.incumbentMaire.isRunningAgain}
                  electionCompleted={!!round2Passed}
                  resultStatus={
                    commune.hasResults &&
                    commune.incumbentMaire.isRunningAgain &&
                    commune.incumbentMaire.candidacy
                      ? (() => {
                          const maireList = commune.lists.find(
                            (l) => l.name === commune.incumbentMaire!.candidacy!.listName
                          );
                          if (!maireList || maireList.round1Pct == null) return null;
                          if (maireList.isElected) return "reelected" as const;
                          // T2 results available: qualified but not elected = defeated
                          if (commune.hasT2Results && maireList.round2Pct != null)
                            return "defeated" as const;
                          if (maireList.round1Qualified) return "runoff" as const;
                          return "defeated" as const;
                        })()
                      : null
                  }
                />
              </div>
            );
          })()}

        {/* Radiographie */}
        <section className="mb-8">
          <CommuneRadiographie
            listCount={commune.stats.listCount}
            candidateCount={commune.stats.candidateCount}
            population={commune.population}
            totalSeats={commune.totalSeats}
            femaleRate={commune.stats.femaleRate}
            nationalPoliticiansCount={commune.stats.nationalPoliticiansCount}
            participationRate={commune.participation?.participationRate}
          />
        </section>

        {/* Historique 2020 */}
        {historique2020 && (
          <section className="mb-8">
            <HistoriqueSection data={historique2020} year={2020} />
          </section>
        )}

        {/* Historique 2014 */}
        {historique2014 && (
          <section className="mb-8">
            <HistoriqueSection data={historique2014} year={2014} />
          </section>
        )}

        {/* Lists & candidates */}
        <section>
          <h2 className="text-lg font-semibold mb-4">
            {commune.hasResults ? "Résultats par liste" : "Listes et candidats"}
          </h2>
          {commune.lists.some((l) => l.nuance) && (
            <p className="mb-4 text-sm text-muted-foreground">
              Nuance attribuée à chaque liste par le ministère de l{"'"}Intérieur, dans les communes
              de 3 500 habitants et plus et les chefs-lieux d{"'"}arrondissement : elle n{"'"}est
              pas choisie par les candidats et ne dit pas leur appartenance à un parti.{" "}
              <a
                href={NUANCES_2026_SOURCES.referentiel.url}
                target="_blank"
                rel="noopener noreferrer"
                className="link-inline"
              >
                Grille des nuances
              </a>
            </p>
          )}
          {commune.lists.length > 0 ? (
            <div className="space-y-4">
              {commune.lists.map((list) => (
                <ListCard
                  key={list.name}
                  name={list.name}
                  nuance={list.nuance}
                  candidateCount={list.candidateCount}
                  femaleCount={list.femaleCount}
                  teteDeListe={{
                    candidateName: list.teteDeListe.candidateName,
                    politician: list.teteDeListe.politician
                      ? {
                          slug: list.teteDeListe.politician.slug,
                          fullName: list.teteDeListe.politician.fullName,
                        }
                      : null,
                  }}
                  members={list.members.map(toListCardMember)}
                  incumbentMaireLastName={commune.incumbentMaire?.maire.lastName ?? null}
                  incumbentMaireGender={commune.incumbentMaire?.maire.gender ?? null}
                  round1Pct={list.round1Pct}
                  round1Votes={list.round1Votes}
                  round1Qualified={list.round1Qualified}
                  round2Pct={list.round2Pct}
                  round2Votes={list.round2Votes}
                  isElected={list.isElected}
                />
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground">Aucune liste déposée pour le moment.</p>
          )}
        </section>

        <div className="mt-8">
          <CommuneTerritoireLink inseeCode={commune.id} name={commune.name} />
        </div>
      </div>
    </>
  );
}
