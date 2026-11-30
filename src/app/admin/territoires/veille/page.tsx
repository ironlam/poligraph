import { getDepartmentName, getDepartmentSlug } from "@/config/departments";
import { getRegionByCode } from "@/config/regions";
import { db } from "@/lib/db";
import { parseEvenementPayload, phraseEvenement } from "@/lib/territoires/evenements";
import { territoireDepartementPath, territoireRegionPath } from "@/lib/territoires/paths";
import { VEILLE_CLE } from "@/lib/territoires/veille";
import { BrouillonVeille } from "./BrouillonVeille";

export const metadata = {
  title: "Veille des territoires (admin)",
  robots: { index: false },
};

const PAGE_SIZE = 50;

function territoire(type: string, code: string | null) {
  if (!code) return null;
  if (type === "REG") {
    const region = getRegionByCode(code);
    return region
      ? { nom: `Région ${region.name}`, href: territoireRegionPath(region.slug) }
      : null;
  }
  const nom = getDepartmentName(code);
  return nom ? { nom, href: territoireDepartementPath(getDepartmentSlug(nom)) } : null;
}

async function loadBrouillons() {
  // The territory columns lead the table's index and the watch only writes departments and
  // regions: the read stays on their few rows and comes back grouped by territory.
  const rows = await db.territoireEvenement.findMany({
    where: {
      territoryType: { in: ["DEP", "REG"] },
      status: "DRAFT",
      dedupeKey: { startsWith: VEILLE_CLE },
    },
    orderBy: [{ territoryType: "asc" }, { territoryCode: "asc" }, { occurredOn: "desc" }],
    take: PAGE_SIZE,
    select: {
      id: true,
      type: true,
      territoryType: true,
      territoryCode: true,
      occurredOn: true,
      payload: true,
      sourceLabel: true,
      sourceUrl: true,
    },
  });
  return rows.map((r) => {
    const evenement = parseEvenementPayload(r.type, r.payload);
    return {
      ...r,
      phrase: evenement ? phraseEvenement(evenement) : null,
      territoire: territoire(r.territoryType, r.territoryCode),
    };
  });
}

export default async function AdminVeilleTerritoiresPage() {
  const brouillons = await loadBrouillons();
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-display font-bold tracking-tight">Veille des territoires</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Brouillons déposés par la veille, classés par territoire. Ouvrez la source, vérifiez le
          fait, la date et le territoire, puis publiez ou rejetez. Rien ne se publie sans vous. La
          publication rafraîchit la page du territoire et son flux RSS.
        </p>
      </header>

      {brouillons.length === 0 && <p className="text-sm">Aucun brouillon en attente.</p>}
      {brouillons.length === PAGE_SIZE && (
        <p className="text-sm text-muted-foreground">
          Les {PAGE_SIZE} premiers brouillons sont affichés. Les suivants arrivent à mesure que vous
          traitez ceux-ci.
        </p>
      )}

      {brouillons.map((b) => (
        <BrouillonVeille key={b.id} brouillon={b} />
      ))}
    </div>
  );
}
