import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import {
  AffairCaseAddAffair,
  AffairCaseDetailsForm,
  AffairCaseRemoveAffair,
} from "@/components/admin/AffairCaseControls";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AFFAIR_STATUS_LABELS,
  INVOLVEMENT_COLORS,
  INVOLVEMENT_LABELS,
  PUBLICATION_STATUS_LABELS,
} from "@/config/labels";
import { formatDate } from "@/lib/utils";
import { getAffairCaseDetail } from "@/services/affairs/affair-case";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function AffairCaseDetailPage({ params }: PageProps) {
  const { id } = await params;
  const detail = await getAffairCaseDetail(id);
  if (!detail) notFound();

  const byId = new Map(detail.affairs.map((a) => [a.id, a]));
  const names = (affairIds: string[]) =>
    [...new Set(affairIds.map((a) => byId.get(a)?.politician.fullName).filter(Boolean))].join(", ");
  const published = detail.affairs.filter((a) => a.publicationStatus === "PUBLISHED").length;

  return (
    <div className="max-w-4xl space-y-6">
      <AdminPageHeader
        title={detail.title}
        description={`Slug ${detail.slug} · ${detail.affairs.length} fiche${detail.affairs.length > 1 ? "s" : ""}, dont ${published} publiée${published > 1 ? "s" : ""}.`}
        help="Le dossier ne publie rien : seules les fiches publiées y apparaîtront côté public, avec l’implication de chacune. Chaque modification est inscrite au journal d’audit."
      />

      <Card>
        <CardHeader>
          <CardTitle>Personnes et fiches</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {detail.affairs.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune fiche dans ce dossier.</p>
          ) : (
            <ul className="divide-y">
              {detail.affairs.map((a) => (
                <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-medium">{a.politician.fullName}</p>
                    <Link
                      href={`/admin/affaires/${a.id}`}
                      prefetch={false}
                      className="text-sm text-primary hover:underline"
                    >
                      {a.title}
                    </Link>
                    <div className="flex flex-wrap gap-2 text-xs">
                      <Badge variant="outline">{AFFAIR_STATUS_LABELS[a.status]}</Badge>
                      <Badge variant="outline" className={INVOLVEMENT_COLORS[a.involvement]}>
                        {INVOLVEMENT_LABELS[a.involvement]}
                      </Badge>
                      <Badge
                        variant={a.publicationStatus === "PUBLISHED" ? "default" : "secondary"}
                      >
                        {PUBLICATION_STATUS_LABELS[a.publicationStatus]}
                      </Badge>
                      {a.publicId && <span className="text-muted-foreground">{a.publicId}</span>}
                    </div>
                    {a.involvement === "MENTIONED_ONLY" && (
                      <p className="text-xs text-amber-800 dark:text-amber-300">
                        Simple mention : une personne citée n’entre pas dans un dossier pour
                        compléter le tableau.
                      </p>
                    )}
                  </div>
                  <AffairCaseRemoveAffair
                    caseId={detail.id}
                    affairId={a.id}
                    label={`${a.politician.fullName}, ${a.title}`}
                  />
                </li>
              ))}
            </ul>
          )}
          <AffairCaseAddAffair caseId={detail.id} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Articles de presse ({detail.articles.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {detail.articles.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucun article rattaché aux fiches de ce dossier.
            </p>
          ) : (
            <ul className="divide-y">
              {detail.articles.map((article) => (
                <li key={article.id} className="py-2 text-sm">
                  <a
                    href={article.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-primary hover:underline"
                  >
                    {article.title}
                    <span className="sr-only"> (nouvel onglet)</span>
                  </a>
                  <p className="text-muted-foreground">
                    {article.feedSource} · {formatDate(article.publishedAt)} · rattaché à{" "}
                    {names(article.affairIds)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Décisions de justice ({detail.decisions.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {detail.decisions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucune décision rattachée aux fiches de ce dossier.
            </p>
          ) : (
            <ul className="divide-y">
              {detail.decisions.map((d) => (
                <li key={d.id} className="py-2 text-sm">
                  <p className="font-medium">
                    {[d.court, d.chamber].filter(Boolean).join(", ") ||
                      "Juridiction non renseignée"}
                    {d.decisionDate && `, ${formatDate(d.decisionDate)}`}
                    {d.pourvoiNumber && ` · pourvoi ${d.pourvoiNumber}`}
                  </p>
                  <p className="text-muted-foreground">
                    {d.solution ? `${d.solution} · ` : ""}rattachée à {names(d.affairIds)}
                    {d.affairIds.length > 1 && " (partagée)"}
                  </p>
                  {d.sourceUrl && (
                    <a
                      href={d.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-primary hover:underline"
                    >
                      Texte de la décision<span className="sr-only"> (nouvel onglet)</span>
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Titre et résumé</CardTitle>
        </CardHeader>
        <CardContent>
          <AffairCaseDetailsForm caseId={detail.id} title={detail.title} summary={detail.summary} />
        </CardContent>
      </Card>
    </div>
  );
}
