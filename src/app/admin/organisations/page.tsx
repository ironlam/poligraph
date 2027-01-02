import type { Metadata } from "next";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma";
import { isMissingTableError } from "@/lib/data/commune-population";
import { normalizeOrganizationName } from "@/lib/interests/organization-names";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { AliasReviewForm, type AliasSuggestion } from "./AliasReviewForm";

export const metadata: Metadata = { title: "Organisations citées - Admin" };
export const dynamic = "force-dynamic";

/** Names reviewed per screen, the most cited first. */
const PAGE_SIZE = 50;
/** Directory organisations loaded to suggest a match (3,983 on 2027-01-01). */
const MAX_SUGGESTION_POOL = 20_000;

type PendingRow = {
  id: string;
  label: string;
  normalized: string;
  citations: number;
  excerpt: string;
};

export default async function AdminOrganisationsPage() {
  let pending: PendingRow[];
  let pool: { publicId: string; name: string; hatvpCategory: string | null }[];
  try {
    pending = await db.$queryRaw<PendingRow[]>(Prisma.sql`
      SELECT al."id", al."label", al."normalized", count(c."id")::int AS "citations",
             (array_agg(c."excerpt" ORDER BY c."createdAt" DESC))[1] AS "excerpt"
      FROM "OrganizationAlias" al
      JOIN "AmendmentOrganizationCitation" c ON c."aliasId" = al."id"
      WHERE al."status" = 'PENDING'
      GROUP BY al."id"
      ORDER BY "citations" DESC, al."label" ASC
      LIMIT ${PAGE_SIZE}
    `);
    pool = await db.organization.findMany({
      select: { publicId: true, name: true, hatvpCategory: true },
      orderBy: { name: "asc" },
      take: MAX_SUGGESTION_POOL,
    });
  } catch (error) {
    if (!isMissingTableError(error)) throw error;
    return (
      <div className="space-y-4">
        <h1 className="title-section">Organisations citées</h1>
        <p className="text-muted-foreground">
          Les tables n&apos;existent pas encore : appliquer la migration{" "}
          <code>20270102000000_interets_declares</code>.
        </p>
      </div>
    );
  }

  // Suggestions only: same name once normalized, or an acronym in brackets. The reviewer decides.
  const byName = new Map<string, AliasSuggestion[]>();
  for (const o of pool) {
    const keys = [normalizeOrganizationName(o.name)];
    const acronym = /\(([^)]{2,15})\)\s*$/.exec(o.name)?.[1];
    if (acronym) keys.push(normalizeOrganizationName(acronym));
    for (const key of keys) {
      const list = byName.get(key) ?? [];
      list.push({ publicId: o.publicId, name: o.name, category: o.hatvpCategory });
      byName.set(key, list);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="title-section">Organisations citées</h1>
        <p className="text-sm text-muted-foreground">
          Noms trouvés dans les exposés sommaires (« cet amendement a été travaillé avec… »). Un nom
          en attente n&apos;apparaît sur aucune fiche. Rattacher par SIREN ou à une organisation du
          répertoire HATVP, jamais sur la seule ressemblance du nom. Les plus cités d&apos;abord (
          {pending.length} affichés).
        </p>
      </div>
      {pending.length === 0 && <p className="text-muted-foreground">Rien à relire.</p>}
      {pending.map((p) => (
        <Card key={p.id}>
          <CardHeader>
            <h2 className="title-card">
              {p.label}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                · {p.citations} amendement{p.citations > 1 ? "s" : ""}
              </span>
            </h2>
            {/* Texte de l'auteur, affiché brut. */}
            <p className="text-sm text-muted-foreground">« {p.excerpt} »</p>
          </CardHeader>
          <CardContent>
            <AliasReviewForm
              aliasId={p.id}
              label={p.label}
              suggestions={byName.get(p.normalized) ?? []}
            />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
