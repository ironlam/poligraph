import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Fold } from "@/components/ui/Fold";
import { HorizontalBars } from "./HorizontalBars";
import { GroupDynamics } from "./GroupDynamics";
import { MethodologyDisclaimer } from "./MethodologyDisclaimer";
import { KpiGrid, KpiTile } from "./KpiGrid";
import { formatDate } from "@/lib/utils";
import { STAT_ACCENTS } from "@/config/colors";
import { ROUTES } from "@/config/routes";
import { themeToSlug, themeFromSlug } from "@/lib/theme-utils";
import type { ThemeCategory } from "@/generated/prisma";
import type {
  LegislativeStatsResult,
  ThemeDistribution,
  KeyVote,
  GroupDynamicsStats,
} from "@/services/voteStats";

interface LegislativeSectionProps {
  stats: LegislativeStatsResult;
  dynamicsAN: GroupDynamicsStats[];
  dynamicsSENAT: GroupDynamicsStats[];
}

function ThemeBars({ themes, title }: { themes: ThemeDistribution[]; title: string }) {
  if (themes.length === 0) {
    return <p className="text-sm text-muted-foreground">Aucune donnée disponible</p>;
  }
  const maxCount = Math.max(...themes.map((t) => t.count));
  return (
    <HorizontalBars
      title={title}
      maxValue={maxCount}
      bars={themes.slice(0, 10).map((t) => {
        // Themes come from a StatsSnapshot JSON blob, so the key is not
        // guaranteed to still be a live category. Round-trip through the slug
        // table and only link the ones the theme route can actually serve.
        const slug = themeToSlug(t.theme as ThemeCategory);
        return {
          label: t.label,
          value: t.count,
          suffix: " scrutins",
          href: themeFromSlug(slug) ? ROUTES.voteTheme(slug) : undefined,
        };
      })}
    />
  );
}

/** Votes shown before the fold: the closest ones, the rest stays one tap away. */
const KEY_VOTES_SHOWN = 3;

function KeyVotesList({ votes }: { votes: KeyVote[] }) {
  if (votes.length === 0) {
    return <p className="text-sm text-muted-foreground">Aucun scrutin disponible</p>;
  }
  const folded = votes.slice(KEY_VOTES_SHOWN);
  return (
    <>
      <KeyVoteRows votes={votes.slice(0, KEY_VOTES_SHOWN)} />
      {folded.length > 0 && (
        <Fold
          className="mt-2 border-t"
          summary={
            folded.length === 1
              ? "Afficher le vote suivant"
              : `Afficher les ${folded.length} autres votes`
          }
        >
          <KeyVoteRows votes={folded} />
        </Fold>
      )}
    </>
  );
}

function KeyVoteRows({ votes }: { votes: KeyVote[] }) {
  return (
    <div className="divide-y">
      {votes.map((v) => (
        <div key={v.id} className="py-3 first:pt-0 last:pb-0">
          <div className="flex items-start gap-2 mb-1.5">
            <Badge
              variant={v.result === "ADOPTED" ? "default" : "destructive"}
              className="text-[10px] py-0 px-1.5 shrink-0 mt-0.5"
            >
              {v.result === "ADOPTED" ? "Adopté" : "Rejeté"}
            </Badge>
            <Link
              href={`/parlement/votes/${v.slug || v.id}`}
              prefetch={false}
              className="text-sm font-medium hover:underline leading-snug"
            >
              {capitalizeFirst(v.title)}
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground pl-0">
            <span>{formatDate(v.votingDate)}</span>
            {v.themeLabel && (
              <Badge variant="outline" className="text-xs py-0">
                {v.themeLabel}
              </Badge>
            )}
            <span className="text-green-700 dark:text-green-400">{v.votesFor} pour</span>
            <span>/</span>
            <span className="text-red-700 dark:text-red-400">{v.votesAgainst} contre</span>
            <span>/</span>
            <span>{v.votesAbstain} abst.</span>
          </div>
        </div>
      ))}
    </div>
  );
}

export function LegislativeSection({ stats, dynamicsAN, dynamicsSENAT }: LegislativeSectionProps) {
  const { kpi, themesAN, themesSENAT, keyVotesAN, keyVotesSENAT } = stats;

  return (
    <section aria-labelledby="legislative-heading" className="py-8">
      {/* KPI Cards */}
      <KpiGrid columns={3} className="mb-2">
        <KpiTile
          value={kpi.scrutinsAnalyses.toLocaleString("fr-FR")}
          label="Scrutins analysés"
          valueStyle={{ color: STAT_ACCENTS.primary.border }}
        />
        <KpiTile
          value={kpi.textesAdoptes.toLocaleString("fr-FR")}
          label="Textes adoptés"
          valueStyle={{ color: STAT_ACCENTS.primary.border }}
        />
        <KpiTile
          value={kpi.dossiersEnDiscussion.toLocaleString("fr-FR")}
          label="Dossiers en discussion"
          valueStyle={{ color: STAT_ACCENTS.primary.border }}
        />
      </KpiGrid>
      <p className="text-xs text-muted-foreground mb-8 text-center">
        XVIIe législature · Données mises à jour quotidiennement
      </p>

      {/* Group dynamics: government alignment */}
      {(dynamicsAN.length > 0 || dynamicsSENAT.length > 0) && (
        <div className="mb-8">
          <h2 className="text-lg font-semibold mb-1">Rapport de forces</h2>
          <p className="text-sm text-muted-foreground mb-4">
            Positionnement des groupes parlementaires par rapport au gouvernement
          </p>
          <GroupDynamics dynamicsAN={dynamicsAN} dynamicsSENAT={dynamicsSENAT} />
        </div>
      )}

      {/* Theme priorities */}
      <div className="mb-8">
        <h2 className="text-lg font-semibold mb-1">Thèmes prioritaires</h2>
        <p className="text-sm text-muted-foreground mb-4">
          Répartition thématique des scrutins par chambre
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Assemblée nationale</CardTitle>
            </CardHeader>
            <CardContent>
              <ThemeBars themes={themesAN} title="Thèmes AN" />
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Sénat</CardTitle>
            </CardHeader>
            <CardContent>
              <ThemeBars themes={themesSENAT} title="Thèmes Sénat" />
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Key votes */}
      <div className="mb-8">
        <h2 className="text-lg font-semibold mb-1">Votes marquants</h2>
        <p className="text-sm text-muted-foreground mb-4">
          Scrutins récents les plus serrés entre pour et contre
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Assemblée nationale</CardTitle>
            </CardHeader>
            <CardContent>
              <KeyVotesList votes={keyVotesAN} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Sénat</CardTitle>
            </CardHeader>
            <CardContent>
              <KeyVotesList votes={keyVotesSENAT} />
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Methodology */}
      <MethodologyDisclaimer>
        Données issues de l&apos;open data de l&apos;Assemblée nationale et du Sénat (XVIIe
        législature). L&apos;alignement gouvernemental mesure le pourcentage de scrutins où un
        groupe vote dans le même sens que le groupe majoritaire (EPR à l&apos;AN, RDPI au Sénat). La
        cohésion mesure l&apos;unité interne de chaque groupe. La classification thématique est
        réalisée par IA (13 catégories).
      </MethodologyDisclaimer>
    </section>
  );
}

function capitalizeFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
