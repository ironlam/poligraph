import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AffairCaseCreateForm } from "@/components/admin/AffairCaseControls";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { listAffairCases } from "@/services/affairs/affair-case";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AffairCasesPage() {
  const cases = await listAffairCases();

  return (
    <div className="max-w-4xl space-y-6">
      <AdminPageHeader
        title="Dossiers communs"
        description="Les affaires de plusieurs personnes nées d’une même procédure."
        help="Un dossier ne publie rien et ne porte ni statut ni implication : chaque personne garde sa fiche. Sur la page publique d’une fiche, la section « Dans le même dossier » cite les autres fiches publiées."
      />

      <Card>
        <CardContent className="pt-6">
          <AffairCaseCreateForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            {cases.length} dossier{cases.length > 1 ? "s" : ""}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {cases.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun dossier pour l’instant.</p>
          ) : (
            <ul className="divide-y">
              {cases.map((c) => (
                <li key={c.id} className="py-3">
                  <Link
                    href={`/admin/affaires/dossiers/${c.id}`}
                    prefetch={false}
                    className="font-medium text-primary hover:underline"
                  >
                    {c.title}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    {c.people.join(", ") || "aucune fiche"} · {c.affairCount} fiche
                    {c.affairCount > 1 ? "s" : ""}, dont {c.publishedCount} publiée
                    {c.publishedCount > 1 ? "s" : ""} · modifié le {formatDate(c.updatedAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
