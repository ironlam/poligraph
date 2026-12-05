import { formatCompactCurrency } from "@/lib/utils";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import type { DeclarationSectionStatus } from "@/types/hatvp";
import type { GlossaryKey } from "@/config/glossary";

interface DeclarationMetricsProps {
  totalPortfolioValue: number | null;
  totalCompanies: number;
  latestAnnualIncome: number | null;
  electoralMandatesCount: number;
  directorshipsCount: number;
  electoralMandatesStatus?: DeclarationSectionStatus;
  directorshipsStatus?: DeclarationSectionStatus;
}

const HATVP_DI_URL =
  "https://www.hatvp.fr/espacedeclarant/patrimoine-interets-instruments-financiers/la-declaration-dinterets/";

function sectionCount(count: number, status?: DeclarationSectionStatus): string {
  if (status === "none") return "Néant déclaré";
  if (status === "unavailable" || count === 0) return "Indisponible";
  return String(count);
}

export function DeclarationMetrics({
  totalPortfolioValue,
  totalCompanies,
  latestAnnualIncome,
  electoralMandatesCount,
  directorshipsCount,
  electoralMandatesStatus,
  directorshipsStatus,
}: DeclarationMetricsProps) {
  const metrics: { value: string; label: string; term: GlossaryKey }[] = [
    {
      value: formatCompactCurrency(totalPortfolioValue),
      label: "Participations financières déclarées",
      term: "portefeuilleTotal",
    },
    {
      value: String(totalCompanies),
      label: "Sociétés déclarées",
      term: "participationsHatvp",
    },
    {
      value: formatCompactCurrency(latestAnnualIncome),
      label: "Revenus annuels déclarés",
      term: "revenusAnnuels",
    },
    {
      value: sectionCount(electoralMandatesCount, electoralMandatesStatus),
      label: "Mandats électifs déclarés",
      term: "mandatsElectifsDeclares",
    },
    {
      value: sectionCount(directorshipsCount, directorshipsStatus),
      label: "Fonctions de direction déclarées",
      term: "fonctionsDirectionDeclarees",
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
      {metrics.map((metric) => (
        <div key={metric.label} className="bg-muted/50 rounded-lg p-3">
          <div className="text-xl sm:text-2xl font-bold tabular-nums break-words">
            {metric.value}
          </div>
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <span>{metric.label}</span>
            <InfoTooltip term={metric.term} href={HATVP_DI_URL} label={metric.label} size="sm" />
          </div>
        </div>
      ))}
    </div>
  );
}
