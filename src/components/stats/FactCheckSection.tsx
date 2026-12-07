import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PoliticianAvatar } from "@/components/politicians/PoliticianAvatar";
import { HorizontalBars } from "./HorizontalBars";
import { ProportionBar } from "./ProportionBar";
import { MethodologyDisclaimer } from "./MethodologyDisclaimer";
import { KpiGrid, KpiTile } from "./KpiGrid";
import { VERDICT_GROUP_COLORS, VERDICT_GROUP_LABELS } from "@/config/labels";
import { statsHref } from "@/config/routes";
import { SITE_URL } from "@/config/site";
import { TableShareSheet } from "@/components/share/TableShareSheet";
import type { TableCardInput } from "@/lib/share-card";
import { FACTCHECK_SOURCE_SILENCE_DAYS } from "@/config/factcheck-feeds";
import type { SourceFreshness } from "@/lib/factchecks/source-freshness";
import { formatDateShort } from "@/lib/utils";

interface VerdictBreakdown {
  vrai: number;
  trompeur: number;
  faux: number;
  inverifiable: number;
}

interface RankedPolitician {
  fullName: string;
  slug: string;
  photoUrl: string | null;
  blobPhotoUrl: string | null;
  party: string | null;
  partyColor: string | null;
  totalMentions: number;
  breakdown: VerdictBreakdown;
  scoreVrai: number;
  scoreFaux: number;
}

interface RankedParty {
  name: string;
  shortName: string | null;
  color: string | null;
  slug: string | null;
  totalMentions: number;
  breakdown: VerdictBreakdown;
  scoreVrai: number;
  scoreFaux: number;
}

/** Anchor of the party table: a shared link lands on the table the card shows. */
const PARTY_TABLE_ANCHOR = "par-parti";

const SHARED_VERDICTS = ["vrai", "trompeur", "faux", "inverifiable"] as const;
const SHARED_VERDICT_LABELS: Record<(typeof SHARED_VERDICTS)[number], string> = {
  vrai: "vrai",
  trompeur: "trompeur",
  faux: "faux",
  inverifiable: "invérifiable",
};

/**
 * The table a shared image prints for the parties: all of them, in the order it receives (most
 * verified first). The four counts of a row add up to its total, and the bar is drawn on that
 * same total: a bar scaled on fewer statements than the figure beside it would show one "faux"
 * out of ten as a full red bar. The note explains how the outlets work and stops there: it does
 * not tell the reader what to conclude.
 */
export function buildPartyFactCheckTable(
  parties: RankedParty[],
  sourceCount: number
): TableCardInput {
  return {
    context: "Fact-checks",
    title: "Fact-checks par parti",
    subtitle: `Propos attribués à des membres de chaque parti et vérifiés par ${sourceCount} ${sourceCount > 1 ? "médias" : "média"}. Parti actuel de la personne.`,
    legend: SHARED_VERDICTS.map((key) => ({
      label: SHARED_VERDICT_LABELS[key],
      color: VERDICT_GROUP_COLORS[key]!,
    })),
    rows: parties.map((party) => ({
      label: party.shortName ?? party.name,
      segments: SHARED_VERDICTS.map((key) => ({
        value: party.breakdown[key],
        color: VERDICT_GROUP_COLORS[key]!,
      })),
      detail: `${SHARED_VERDICTS.map((key) => party.breakdown[key]).join(" · ")} sur ${party.totalMentions}`,
    })),
    callToAction: "Chaque fact-check sur poligraph.fr",
    note: "Tous les partis comptant au moins 5 propos vérifiés, rangés par nombre de vérifications. Les médias et les fact-checkeurs choisissent les propos qu'ils vérifient.",
  };
}

interface FactCheckSectionProps {
  total: number;
  groups: VerdictBreakdown;
  bySource: { source: string; count: number }[];
  sourceCoverage: SourceFreshness[];
  topVraiSharePoliticians: RankedPolitician[];
  topFauxSharePoliticians: RankedPolitician[];
  topVraiShareParties: RankedParty[];
  topFauxShareParties: RankedParty[];
  /** Every party above the threshold, most verified first: the table the share card prints. */
  partiesByVolume: RankedParty[];
}

/** Date of the newsroom's latest published verification, and whether it has gone silent. */
function coverageNote(line: SourceFreshness): string {
  if (line.lastItemAt === null) return "Aucune vérification publiée";
  const last = `Dernière le ${formatDateShort(line.lastItemAt)}`;
  if (!line.silent) return last;
  return `${last}, aucune depuis plus de ${FACTCHECK_SOURCE_SILENCE_DAYS} jours`;
}

function PoliticianRankingItem({
  pol,
  rank,
  mode,
}: {
  pol: RankedPolitician;
  rank: number;
  mode: "vrai" | "faux";
}) {
  const scorable = pol.totalMentions - pol.breakdown.inverifiable;
  const rawPct =
    scorable > 0
      ? mode === "vrai"
        ? pol.breakdown.vrai / scorable
        : pol.breakdown.faux / scorable
      : 0;
  return (
    <Link
      href={`/politiques/${pol.slug}`}
      prefetch={false}
      className="flex items-center gap-3 hover:bg-muted/50 rounded-lg p-2 -mx-1 sm:-mx-2 transition-colors"
    >
      <span className="text-sm font-bold text-muted-foreground w-6 text-right tabular-nums shrink-0">
        {rank}.
      </span>
      <PoliticianAvatar
        photoUrl={pol.photoUrl}
        blobPhotoUrl={pol.blobPhotoUrl}
        fullName={pol.fullName}
        size="sm"
      />
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium">{pol.fullName}</div>
        <div className="flex items-center gap-2">
          {pol.party && <span className="text-xs text-muted-foreground">{pol.party}</span>}
          <span className="text-xs text-muted-foreground">
            · {pol.totalMentions} fact-check{pol.totalMentions > 1 ? "s" : ""}
          </span>
        </div>
        <div className="mt-1">
          <ProportionBar breakdown={pol.breakdown} />
        </div>
      </div>
      <span
        className="text-sm font-bold tabular-nums shrink-0"
        style={{
          color: mode === "vrai" ? VERDICT_GROUP_COLORS.vrai : VERDICT_GROUP_COLORS.faux,
        }}
      >
        {(rawPct * 100).toFixed(0)}%
      </span>
    </Link>
  );
}

function PartyRankingItem({
  party,
  rank,
  mode,
}: {
  party: RankedParty;
  rank: number;
  mode: "vrai" | "faux";
}) {
  const scorable = party.totalMentions - party.breakdown.inverifiable;
  const rawPct =
    scorable > 0
      ? mode === "vrai"
        ? party.breakdown.vrai / scorable
        : party.breakdown.faux / scorable
      : 0;
  return (
    <Link
      href={party.slug ? `/partis/${party.slug}` : "#"}
      prefetch={false}
      className="flex items-center gap-3 hover:bg-muted/50 rounded-lg p-2 -mx-1 sm:-mx-2 transition-colors"
    >
      <span className="text-sm font-bold text-muted-foreground w-6 text-right tabular-nums shrink-0">
        {rank}.
      </span>
      <div
        className="w-8 h-8 rounded flex items-center justify-center text-white text-xs font-bold shrink-0"
        style={{ backgroundColor: party.color || "#888" }}
      >
        {party.shortName || party.name.slice(0, 3)}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium">{party.name}</div>
        <span className="text-xs text-muted-foreground">
          {party.totalMentions} fact-check{party.totalMentions > 1 ? "s" : ""}
        </span>
        <div className="mt-1">
          <ProportionBar breakdown={party.breakdown} />
        </div>
      </div>
      <span
        className="text-sm font-bold tabular-nums shrink-0"
        style={{
          color: mode === "vrai" ? VERDICT_GROUP_COLORS.vrai : VERDICT_GROUP_COLORS.faux,
        }}
      >
        {(rawPct * 100).toFixed(0)}%
      </span>
    </Link>
  );
}

export function FactCheckSection({
  total,
  groups,
  bySource,
  sourceCoverage,
  topVraiSharePoliticians,
  topFauxSharePoliticians,
  topVraiShareParties,
  topFauxShareParties,
  partiesByVolume,
}: FactCheckSectionProps) {
  const vraiPct = total > 0 ? ((groups.vrai / total) * 100).toFixed(0) : "0";
  const trompeurPct = total > 0 ? ((groups.trompeur / total) * 100).toFixed(0) : "0";
  const fauxPct = total > 0 ? ((groups.faux / total) * 100).toFixed(0) : "0";

  const verdictBars = (["vrai", "trompeur", "faux", "inverifiable"] as const)
    .filter((key) => groups[key] > 0)
    .map((key) => ({
      label: VERDICT_GROUP_LABELS[key]!,
      value: groups[key],
      color: VERDICT_GROUP_COLORS[key]!,
    }));

  return (
    <section aria-labelledby="factcheck-heading" className="py-8">
      <h2 id="factcheck-heading" className="sr-only">
        Fact-checking
      </h2>
      {/* Corpus figures first, then the caveat, which stays above every ranking. */}
      <KpiGrid columns={4} className="mb-4">
        <KpiTile value={total.toLocaleString("fr-FR")} label="Propos vérifiés" />
        <KpiTile
          value={`${vraiPct}%`}
          label="Vrai"
          valueStyle={{ color: VERDICT_GROUP_COLORS.vrai }}
        />
        <KpiTile
          value={`${trompeurPct}%`}
          label="Mitigé"
          valueStyle={{ color: VERDICT_GROUP_COLORS.trompeur }}
        />
        <KpiTile
          value={`${fauxPct}%`}
          label="Faux"
          valueStyle={{ color: VERDICT_GROUP_COLORS.faux }}
        />
      </KpiGrid>

      <div className="mb-8">
        <MethodologyDisclaimer
          details={
            <ul className="list-disc list-inside space-y-1">
              <li>
                <strong>Biais de visibilité :</strong> les figures médiatiques sont plus scrutées
                par les fact-checkeurs
              </li>
              <li>
                <strong>Biais de sélection :</strong> les fact-checkeurs ciblent les propos douteux,
                pas les évidences
              </li>
              <li>
                <strong>Score pondéré :</strong> le classement utilise une moyenne pondérée qui
                réduit l&apos;impact des petits échantillons (méthode bayésienne)
              </li>
              <li>
                <strong>Seuil :</strong> minimum 5 propos vérifiés pour figurer dans les classements
              </li>
              <li>
                <strong>Unité comptée :</strong> uniquement les affirmations dont le responsable
                politique est l&apos;auteur direct, pas les simples mentions
              </li>
              <li>
                <strong>Parti affiché :</strong> affiliation partisane actuelle, pas nécessairement
                celle au moment de l&apos;affirmation
              </li>
            </ul>
          }
        >
          Ces classements décrivent la répartition des verdicts sur un corpus d&apos;affirmations
          attribuées : ils ne constituent pas un jugement global sur l&apos;honnêteté d&apos;une
          personne ou d&apos;un parti. Le nombre de fact-checks reflète surtout la place d&apos;un
          responsable politique dans le débat public.
        </MethodologyDisclaimer>
      </div>

      {/* Politician rankings — 2 columns */}
      <div className="grid md:grid-cols-2 gap-8 mb-8">
        {topVraiSharePoliticians.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Propos les plus souvent jugés vrais</CardTitle>
              <p className="text-sm text-muted-foreground">
                Part des affirmations attribuées jugées vraies (classement pondéré)
              </p>
            </CardHeader>
            <CardContent>
              <div className="space-y-1">
                {topVraiSharePoliticians.map((pol, i) => (
                  <PoliticianRankingItem key={pol.slug} pol={pol} rank={i + 1} mode="vrai" />
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {topFauxSharePoliticians.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Propos les plus souvent jugés faux</CardTitle>
              <p className="text-sm text-muted-foreground">
                Part des affirmations attribuées jugées fausses (classement pondéré)
              </p>
            </CardHeader>
            <CardContent>
              <div className="space-y-1">
                {topFauxSharePoliticians.map((pol, i) => (
                  <PoliticianRankingItem key={pol.slug} pol={pol} rank={i + 1} mode="faux" />
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {partiesByVolume.length > 0 && (
        <div
          id={PARTY_TABLE_ANCHOR}
          className="mb-4 flex scroll-mt-24 flex-wrap items-center justify-between gap-3"
        >
          <h3 className="font-display text-lg font-bold">Par parti</h3>
          <TableShareSheet
            slug="factchecks-par-parti"
            label="Partager le tableau par parti"
            data={{
              title: "Fact-checks par parti",
              text: "Fact-checks par parti : la répartition des verdicts, parti par parti, sur Poligraph",
              url: `${SITE_URL}${statsHref("factchecks")}#${PARTY_TABLE_ANCHOR}`,
            }}
            table={buildPartyFactCheckTable(partiesByVolume, bySource.length)}
          />
        </div>
      )}

      {/* The whole table, rendered on the server: it is what the share card prints and what a
          shared link must show. The two rankings below keep five names each, sorted by score. */}
      {partiesByVolume.length > 0 && (
        <Card className="mb-8">
          <CardHeader>
            <CardTitle className="text-lg">
              Tous les partis, par nombre de propos vérifiés
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Partis comptant au moins 5 propos vérifiés. Parti actuel de la personne.
            </p>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <caption className="sr-only">
                  Répartition des verdicts par parti, du plus vérifié au moins vérifié
                </caption>
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Parti
                    </th>
                    {SHARED_VERDICTS.map((key) => (
                      <th key={key} scope="col" className="px-2 py-2 text-right font-medium">
                        <span className="capitalize">{SHARED_VERDICT_LABELS[key]}</span>
                      </th>
                    ))}
                    <th scope="col" className="py-2 pl-2 text-right font-medium">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {partiesByVolume.map((party) => (
                    <tr key={party.name} className="border-b last:border-0">
                      <th scope="row" className="py-2 pr-3 text-left font-semibold">
                        {party.slug ? (
                          <Link
                            href={`/partis/${party.slug}`}
                            prefetch={false}
                            className="inline-flex min-h-11 items-center underline-offset-2 hover:underline"
                            title={party.name}
                          >
                            {party.shortName ?? party.name}
                          </Link>
                        ) : (
                          <span title={party.name}>{party.shortName ?? party.name}</span>
                        )}
                      </th>
                      {SHARED_VERDICTS.map((key) => (
                        <td key={key} className="px-2 py-2 text-right tabular-nums">
                          {party.breakdown[key].toLocaleString("fr-FR")}
                        </td>
                      ))}
                      <td className="py-2 pl-2 text-right font-semibold tabular-nums">
                        {party.totalMentions.toLocaleString("fr-FR")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Party rankings — 2 columns */}
      <div className="grid md:grid-cols-2 gap-8 mb-8">
        {topVraiShareParties.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">
                Partis : affirmations les plus souvent jugées vraies
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                Part des affirmations attribuées jugées vraies (classement pondéré)
              </p>
            </CardHeader>
            <CardContent>
              <div className="space-y-1">
                {topVraiShareParties.map((party, i) => (
                  <PartyRankingItem key={party.name} party={party} rank={i + 1} mode="vrai" />
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {topFauxShareParties.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">
                Partis : affirmations les plus souvent jugées fausses
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                Part des affirmations attribuées jugées fausses (classement pondéré)
              </p>
            </CardHeader>
            <CardContent>
              <div className="space-y-1">
                {topFauxShareParties.map((party, i) => (
                  <PartyRankingItem key={party.name} party={party} rank={i + 1} mode="faux" />
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Verdict distribution + sources */}
      <div className="grid md:grid-cols-2 gap-8">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Répartition des verdicts</CardTitle>
          </CardHeader>
          <CardContent>
            <HorizontalBars title="Répartition des verdicts de fact-checking" bars={verdictBars} />

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6 pt-4 border-t">
              {(["vrai", "trompeur", "faux", "inverifiable"] as const).map((key) => {
                const pct = total > 0 ? ((groups[key] / total) * 100).toFixed(0) : "0";
                return (
                  <div key={key} className="text-center">
                    <div
                      className="text-2xl font-bold"
                      style={{ color: VERDICT_GROUP_COLORS[key] }}
                    >
                      {pct}%
                    </div>
                    <div className="text-xs text-muted-foreground">{VERDICT_GROUP_LABELS[key]}</div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Par rédaction</CardTitle>
            <p className="text-sm text-muted-foreground">
              Les {sourceCoverage.length} rédactions dont Poligraph reprend les vérifications, avec
              la date de la dernière reçue.
            </p>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {sourceCoverage.map((s) => (
                <li key={s.source} className="flex items-baseline justify-between gap-3 py-1.5">
                  <span className="min-w-0 text-sm">
                    {s.source}
                    <span className="block text-xs text-muted-foreground">{coverageNote(s)}</span>
                  </span>
                  <span className="text-sm font-medium tabular-nums">
                    {s.count.toLocaleString("fr-FR")}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      {/* Legend for proportion bars */}
      <div className="flex items-center justify-center gap-4 mt-6 text-xs text-muted-foreground">
        {(["vrai", "trompeur", "faux", "inverifiable"] as const).map((key) => (
          <div key={key} className="flex items-center gap-1.5">
            <span
              className="inline-block w-3 h-3 rounded-sm"
              style={{ backgroundColor: VERDICT_GROUP_COLORS[key] }}
            />
            {VERDICT_GROUP_LABELS[key]}
          </div>
        ))}
      </div>
    </section>
  );
}
