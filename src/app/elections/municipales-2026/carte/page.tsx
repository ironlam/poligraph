import Link from "next/link";
import { Metadata } from "next";
import { getDepartmentPartyData } from "@/lib/data/municipales";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { PartyMap } from "@/components/elections/municipales/PartyMap";
import { PARTY_COLORS, getPartyColor } from "@/config/party-colors";
import { nuanceLabel } from "@/config/nuances-municipales-2026";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Carte des forces politiques — Municipales 2026",
  description:
    "Cartographie des forces politiques par département pour les élections municipales 2026. Nuance la plus fréquente parmi les listes de chaque département, selon la grille du ministère de l'Intérieur.",
  alternates: { canonical: "/elections/municipales-2026/carte" },
};

export default async function CartePage() {
  const departmentData = await getDepartmentPartyData();

  // Compute national stats
  const totalDepartments = departmentData.length;

  // Find most dominant party nationally (most departments where it's dominant)
  const partyDominanceCount = new Map<string, number>();
  for (const dept of departmentData) {
    if (dept.dominantParty) {
      partyDominanceCount.set(
        dept.dominantParty,
        (partyDominanceCount.get(dept.dominantParty) ?? 0) + 1
      );
    }
  }
  let nationalDominantParty: string | null = null;
  let maxCount = 0;
  for (const [party, count] of partyDominanceCount) {
    if (count > maxCount) {
      maxCount = count;
      nationalDominantParty = party;
    }
  }

  // Collect all unique party labels for the legend
  const allPartyLabels = new Set<string>();
  for (const dept of departmentData) {
    for (const p of dept.parties) {
      allPartyLabels.add(p.label);
    }
  }

  // Build legend: predefined parties first (if present), then others
  const predefinedKeys = Object.keys(PARTY_COLORS);
  const legendParties: Array<{ label: string; color: string }> = [];
  for (const key of predefinedKeys) {
    if (allPartyLabels.has(key)) {
      legendParties.push({ label: key, color: PARTY_COLORS[key]! });
    }
  }
  for (const label of allPartyLabels) {
    if (!predefinedKeys.includes(label)) {
      legendParties.push({ label, color: getPartyColor(label) });
    }
  }

  return (
    <div className="container mx-auto px-4 max-w-6xl">
      <Breadcrumb
        items={[
          { label: "Élections", href: "/elections" },
          { label: "Municipales 2026", href: "/elections/municipales-2026" },
          { label: "Carte" },
        ]}
      />

      {/* Header */}
      <section className="py-4">
        <h1 className="text-3xl font-display font-extrabold tracking-tight mb-2">
          Carte des forces politiques
        </h1>
        <p className="text-muted-foreground text-lg">
          Nuance la plus fréquente parmi les listes de chaque département, telle qu{"'"}attribuée
          par le ministère de l{"'"}Intérieur (communes de 3 500 habitants et plus)
        </p>
      </section>

      {/* Map */}
      <section className="py-6">
        <PartyMap departments={departmentData} />
      </section>

      {/* Legend */}
      {legendParties.length > 0 && (
        <section className="py-6 border-t">
          <h2 className="text-lg font-semibold mb-4">Légende</h2>
          <div className="flex flex-wrap gap-3">
            {legendParties.map((p) => (
              <div key={p.label} className="flex items-center gap-1.5">
                <div
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: p.color }}
                />
                <span className="text-sm">{nuanceLabel(p.label)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* The map only reveals a department's link on a click: without this list the department
          pages have no link a crawler can follow, nor a keyboard path that skips the map. */}
      <section className="py-6 border-t">
        <h2 className="text-lg font-semibold mb-4">Tous les départements</h2>
        <ul className="grid grid-cols-2 gap-x-4 text-sm sm:grid-cols-3 lg:grid-cols-4">
          {[...departmentData]
            .sort((a, b) => a.code.localeCompare(b.code, "fr", { numeric: true }))
            .map((dept) => (
              <li key={dept.code}>
                <Link
                  href={`/elections/municipales-2026/departements/${dept.code}`}
                  prefetch={false}
                  className="flex min-h-11 items-center gap-2 underline decoration-foreground/30 underline-offset-4 hover:text-link hover:decoration-current"
                >
                  <span className="tabular-nums text-muted-foreground">{dept.code}</span>
                  {dept.name}
                </Link>
              </li>
            ))}
        </ul>
      </section>

      {/* Stats summary */}
      <section className="py-6 border-t">
        <h2 className="text-lg font-semibold mb-4">En résumé</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-muted/50 rounded-lg p-4">
            <p className="text-sm text-muted-foreground">Départements couverts</p>
            <p className="text-2xl font-bold tabular-nums">{totalDepartments}</p>
          </div>
          {nationalDominantParty && (
            <div className="bg-muted/50 rounded-lg p-4">
              <p className="text-sm text-muted-foreground">
                Nuance en tête dans le plus de départements
              </p>
              <div className="flex items-center gap-2 mt-1">
                <div
                  className="w-4 h-4 rounded-full shrink-0"
                  style={{ backgroundColor: getPartyColor(nationalDominantParty) }}
                />
                <p className="text-2xl font-bold">{nuanceLabel(nationalDominantParty)}</p>
                <span className="text-sm text-muted-foreground">
                  ({maxCount} département{maxCount > 1 ? "s" : ""})
                </span>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
