import Link from "next/link";
import {
  CONSEIL_DOCUMENT_LABELS,
  CONSEIL_FILE_ADMIN,
  CONSEIL_SIGNALEMENT_CLE,
} from "@/config/conseil-municipal";
import { Card } from "@/components/ui/card";
import { db } from "@/lib/db";
import { estSurSiteOfficiel, hoteAffiche } from "@/lib/territoires/conseil-signalement";
import { parseEvenementPayload } from "@/lib/territoires/evenements";
import { ficheCoordonneesSchema } from "@/lib/territoires/coordonnees";
import { territoireCommuneConseilPath } from "@/lib/territoires/paths";
import { formatDateFrUTC } from "@/lib/utils";
import { SignalementActions } from "./SignalementActions";

export const metadata = {
  title: "Signalements des conseils municipaux (admin)",
  robots: { index: false },
};
export const dynamic = "force-dynamic";

async function loadSignalements() {
  // Admin only, a few dozen drafts at most: the filter on type scans the COM rows of the table
  // (68 000 on 2027-01-01), well under a second.
  const rows = await db.territoireEvenement.findMany({
    where: {
      type: "DOCUMENT_CONSEIL_MUNICIPAL",
      territoryType: "COM",
      status: "DRAFT",
      dedupeKey: { startsWith: CONSEIL_SIGNALEMENT_CLE },
    },
    orderBy: [{ createdAt: "asc" }],
    take: CONSEIL_FILE_ADMIN,
    select: {
      id: true,
      territoryCode: true,
      occurredOn: true,
      payload: true,
      sourceUrl: true,
      createdAt: true,
    },
  });
  const codes = [...new Set(rows.flatMap((r) => (r.territoryCode ? [r.territoryCode] : [])))];
  const [communes, coordonnees] = await Promise.all([
    db.commune.findMany({ where: { id: { in: codes } }, select: { id: true, name: true } }),
    db.territoireCoordonnees.findMany({
      where: { territoryType: "COM", territoryCode: { in: codes } },
      select: { territoryCode: true, fiche: true },
    }),
  ]);
  const noms = new Map(communes.map((c) => [c.id, c.name]));
  const sites = new Map(
    coordonnees.map((c) => [
      c.territoryCode,
      ficheCoordonneesSchema.safeParse(c.fiche).data?.siteWeb,
    ])
  );
  return rows.map((r) => {
    const evenement = parseEvenementPayload("DOCUMENT_CONSEIL_MUNICIPAL", r.payload);
    const code = r.territoryCode ?? "";
    const siteWeb = sites.get(code) ?? null;
    return {
      id: r.id,
      code,
      nom: noms.get(code) ?? code,
      seance: r.occurredOn.toISOString().slice(0, 10),
      recuLe: r.createdAt.toISOString().slice(0, 10),
      document: evenement?.type === "DOCUMENT_CONSEIL_MUNICIPAL" ? evenement.document : null,
      url: r.sourceUrl,
      hote: hoteAffiche(r.sourceUrl),
      siteWeb,
      officiel: estSurSiteOfficiel(r.sourceUrl, siteWeb),
    };
  });
}

export default async function AdminConseilsPage() {
  const signalements = await loadSignalements();
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-display font-bold tracking-tight">
          Signalements des conseils municipaux
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Liens envoyés par des visiteurs depuis les pages « conseil municipal ». Ouvrez le lien,
          vérifiez qu{"'"}il mène à un document officiel de la commune, du type indiqué et de la
          séance indiquée, puis publiez ou rejetez. Rien ne se publie sans vous. La publication
          rafraîchit la page de la commune et sa page du conseil.
        </p>
      </header>

      {signalements.length === 0 && <p className="text-sm">Aucun signalement en attente.</p>}
      {signalements.length === CONSEIL_FILE_ADMIN && (
        <p className="text-sm text-muted-foreground">
          Les {CONSEIL_FILE_ADMIN} plus anciens sont affichés. Les suivants arrivent à mesure que
          vous traitez ceux-ci.
        </p>
      )}

      {signalements.map((s) => (
        <Card key={s.id} className="space-y-3 p-5">
          <div>
            <h2 className="font-semibold">
              <Link
                href={territoireCommuneConseilPath(s.code, s.nom)}
                className="underline"
                target="_blank"
              >
                {s.nom} ({s.code})
              </Link>
              {" · "}
              {s.document ? CONSEIL_DOCUMENT_LABELS[s.document] : "Type illisible"}
            </h2>
            <p className="text-sm text-muted-foreground">
              Séance du {formatDateFrUTC(s.seance)} · reçu le {formatDateFrUTC(s.recuLe)}
            </p>
          </div>
          {/* Plain text link, never rendered as HTML: the address comes from an anonymous visitor. */}
          <p className="break-all text-sm">
            <a
              href={s.url}
              target="_blank"
              rel="nofollow noopener noreferrer"
              className="text-primary underline"
            >
              {s.url}
            </a>
          </p>
          <p className="text-sm">
            {s.officiel ? (
              <span className="font-semibold">Sur le site officiel de la commune ({s.hote}).</span>
            ) : (
              <span className="font-semibold text-destructive">
                Hors du site officiel connu
                {s.siteWeb ? ` (${hoteAffiche(s.siteWeb)})` : " (aucun site dans l'annuaire)"} :
                vérifiez que l{"'"}hébergeur ({s.hote}) publie bien pour la commune.
              </span>
            )}
          </p>
          <SignalementActions id={s.id} />
        </Card>
      ))}
    </div>
  );
}
