import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CourtDecisionLinks } from "@/components/admin/CourtDecisionLinks";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AFFAIR_CATEGORY_LABELS, INVOLVEMENT_LABELS, INVOLVEMENT_COLORS } from "@/config/labels";
import { AffairStatusNotice } from "@/components/affairs/AffairStatusNotice";
import { AffairProcedureStatus } from "@/components/admin/AffairProcedureStatus";
import { formatDate } from "@/lib/utils";
import { AffairPublishControl } from "@/components/admin/AffairPublishControl";
import { involvementRequiresNote } from "@/lib/affairs/involvement-note";
import { AffairMergePanel } from "@/components/admin/AffairMergePanel";
import type { BlockingDecision as BlockingDecisionPayload } from "@/lib/affairs/blocking-decisions";
import { PublicationStatus } from "@/generated/prisma";
import { AffairMonitoringCard } from "@/components/admin/AffairMonitoringCard";
import { AffairRepliesCard } from "@/components/admin/AffairRepliesCard";
import { AffairEventsCard } from "@/components/admin/AffairEventsCard";
import { parisDay } from "@/lib/affairs/monitoring/cadence";
import { dayKey } from "@/lib/affairs/monitoring/labels";
import { getAffairMonitoringPanel } from "@/lib/affairs/monitoring/queries";
import { parseEventPrefill } from "@/lib/affairs/events/prefill";
import { AffairCaseAttach } from "@/components/admin/AffairCaseControls";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function getAffair(id: string) {
  return db.affair.findUnique({
    where: { id },
    include: {
      politician: { select: { id: true, fullName: true, slug: true } },
      sources: { orderBy: { publishedAt: "desc" } },
      replies: {
        select: {
          id: true,
          author: true,
          text: true,
          receivedAt: true,
          publishedAt: true,
          version: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      },
      case: {
        select: {
          id: true,
          title: true,
          affairs: { select: { id: true, politician: { select: { fullName: true } } } },
        },
      },
      // Links only: this surface manages the affair ↔ decision relation, never the
      // decision catalogue itself (#536).
      courtDecisions: {
        select: { notes: true, courtDecision: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });
}

/** Every step of the procedure, whatever its status: drafts and retractions are edited here. */
async function getAffairEvents(affairId: string) {
  return db.affairEvent.findMany({
    where: { affairId },
    select: {
      id: true,
      type: true,
      status: true,
      date: true,
      datePrecision: true,
      dateEnd: true,
      occurrence: true,
      outcome: true,
      title: true,
      court: true,
      description: true,
      sourceUrl: true,
      sourceTitle: true,
      sourceKind: true,
      incidental: true,
      corroborationUrl: true,
      retractionReason: true,
    },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
  });
}

/**
 * The person's other affairs, for the merge panel. Same politician only: the
 * merge service refuses a cross-person absorption, since Affair is 1:1 with
 * Politician and moving one person's sources onto another's fiche then deleting
 * the row would be a loss, not a merge.
 */
async function getSiblingAffairs(politicianId: string, exceptId: string) {
  return db.affair.findMany({
    where: { politicianId, id: { not: exceptId } },
    select: {
      id: true,
      title: true,
      status: true,
      category: true,
      publicationStatus: true,
      _count: { select: { sources: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

async function updatePublicationStatus(
  id: string,
  status: PublicationStatus
): Promise<{ ok: true } | { ok: false; error: string; blocking?: BlockingDecisionPayload[] }> {
  "use server";
  const { isAuthenticated } = await import("@/lib/auth");
  const { db } = await import("@/lib/db");
  const { invalidateEntity, invalidateAffectedPoliticians } = await import("@/lib/cache");
  const { revalidatePath } = await import("next/cache");
  const { assertPublishable, PublishGuardError, VERIFIED_BY_MODERATION, PUBLISHED_STATUS } =
    await import("@/lib/affairs/publish-guard");

  const authenticated = await isAuthenticated();
  if (!authenticated) {
    return { ok: false, error: "Non autorisé" };
  }

  // Needed to invalidate the public surfaces: the affair page is keyed by slug
  // and the politician profile embeds the affair list.
  const target = await db.affair.findUnique({
    where: { id },
    select: { slug: true, politician: { select: { slug: true } } },
  });
  if (!target) {
    return { ok: false, error: "Affaire introuvable" };
  }

  if (status === PUBLISHED_STATUS) {
    // RGPD art. 10 : publication uniquement via le guard (sources +
    // rattachements validés, verifiedAt/verifiedBy écrits atomiquement).
    // Le refus est RETOURNÉ, pas jeté : en production, Next masque le message
    // des erreurs levées par une action serveur et la page tombe sur l'error
    // boundary générique au lieu d'afficher la raison au modérateur.
    try {
      await assertPublishable(id, { verifiedBy: VERIFIED_BY_MODERATION });
    } catch (err) {
      if (err instanceof PublishGuardError) {
        // The reasons carry the blocking decision ids. Flattening them to a sentence used
        // to strand the moderator: told that a decision blocked them, with no way to
        // reach it. They travel to the client so the block is resolvable in place.
        const { loadBlockingDecisions } = await import("@/lib/affairs/blocking-decisions");
        // Toute raison qui porte des identifiants, pas seulement celle qui existait
        // quand ce code a été écrit : la garde en a gagné une seconde
        // (ASSISTED_MATCHING_DECISION), et filtrer sur un code nommé aurait rendu le
        // panneau vide pour une affaire bloquée uniquement par une confirmation assistée.
        const decisionIds = err.reasons.flatMap((r) => ("decisionIds" in r ? r.decisionIds : []));
        return {
          ok: false,
          error: `Affaire non publiable : ${err.reasons.map((r) => r.message).join(" ; ")}`,
          blocking: await loadBlockingDecisions(decisionIds),
        };
      }
      throw err;
    }
    await db.auditLog.create({
      data: {
        action: "UPDATE",
        entityType: "Affair",
        entityId: id,
        changes: { publicationStatus: status },
      },
    });
  } else {
    // Depublication: the row and its audit trail commit together, and nothing
    // is invalidated until the commit succeeds (#572).
    await db.$transaction([
      db.affair.update({ where: { id }, data: { publicationStatus: status } }),
      db.auditLog.create({
        data: {
          action: "UPDATE",
          entityType: "Affair",
          entityId: id,
          changes: { publicationStatus: status },
        },
      }),
    ]);
  }

  // Only past the commit. Purging "affairs" also regenerates the sitemap shards
  // that announce this URL (#572).
  invalidateEntity("affair", target.slug);
  invalidateAffectedPoliticians([target.politician?.slug]);
  const { refreshProfilesForModeration } =
    await import("@/lib/politicians/profile-snapshot/moderation");
  await refreshProfilesForModeration({ affairIds: [id] }, "admin:affaire-statut");
  revalidatePath(`/admin/affaires/${id}`);
  return { ok: true };
}

export default async function AdminAffairDetailPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const prefill = parseEventPrefill(await searchParams);
  const affair = await getAffair(id);

  if (!affair) {
    notFound();
  }

  const [siblings, monitoringPanel, events, caseOptions] = await Promise.all([
    getSiblingAffairs(affair.politician.id, affair.id),
    getAffairMonitoringPanel(affair.id),
    getAffairEvents(affair.id),
    // Only needed to offer a case: cases are few, a plain list is enough.
    affair.case
      ? Promise.resolve([])
      : db.affairCase.findMany({
          select: { id: true, title: true },
          orderBy: { title: "asc" },
          take: 500,
        }),
  ]);
  const tomorrow = dayKey(new Date(parisDay(new Date()).getTime() + 24 * 60 * 60 * 1000));

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link
            href="/admin/affaires"
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            &larr; Retour aux affaires
          </Link>
          <h1 className="text-2xl font-bold mt-2">{affair.title}</h1>
        </div>
        <div className="flex items-center gap-2">
          <AffairPublishControl
            affairId={affair.id}
            politicianId={affair.politician.id}
            politicianName={affair.politician.fullName}
            currentStatus={affair.publicationStatus}
            onChange={updatePublicationStatus}
          />
          <Button asChild>
            <Link href={`/admin/affaires/${affair.id}/edit`}>Modifier</Link>
          </Button>
          <DeleteButton id={affair.id} />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Informations</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            {/* La fiche admin d'abord : depuis l'admin, on veut modérer la personne,
                pas relire sa page publique. Le lien public reste, en second. */}
            <div>
              <p className="text-sm text-muted-foreground">Politique</p>
              <Link
                href={`/admin/politiques/${affair.politician.id}`}
                className="font-medium text-primary hover:underline"
              >
                {affair.politician.fullName}
              </Link>
              <a
                href={`/politiques/${affair.politician.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="ml-2 text-xs text-muted-foreground hover:text-foreground hover:underline"
              >
                fiche publique &nearr;
              </a>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Catégorie</p>
              <p className="font-medium">{AFFAIR_CATEGORY_LABELS[affair.category]}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Rôle et statut du dossier</p>
              <AffairProcedureStatus status={affair.status} involvement={affair.involvement} />
            </div>
            {/* Le champ qui dit si la personne est mise en cause ou visée par les
                faits. Il n'était lisible qu'en ouvrant le formulaire d'édition, si
                bien qu'une fiche « Insultes et menaces contre X » se lisait comme
                une affaire de X. */}
            <div>
              <p className="text-sm text-muted-foreground">Implication</p>
              <Badge variant="outline" className={INVOLVEMENT_COLORS[affair.involvement]}>
                {INVOLVEMENT_LABELS[affair.involvement]}
              </Badge>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Slug</p>
              <p className="font-mono text-sm">{affair.slug}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Date des faits</p>
              <p className="font-medium">
                {affair.factsDate ? formatDate(affair.factsDate) : "non renseignée"}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Date de révélation</p>
              <p className="font-medium">
                {affair.startDate ? formatDate(affair.startDate) : "non renseignée"}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Date du verdict</p>
              <p className="font-medium">
                {affair.verdictDate ? formatDate(affair.verdictDate) : "non renseignée"}
              </p>
            </div>
          </div>

          {affair.involvement !== "DIRECT" && (
            <div className="pt-2 border-t">
              <p className="text-sm text-muted-foreground mb-1">Rôle dans l{"'"}affaire</p>
              {affair.involvementNote?.trim() ? (
                <p className="whitespace-pre-wrap">{affair.involvementNote}</p>
              ) : involvementRequiresNote(affair.involvement) ? (
                <p className="text-sm text-amber-800 dark:text-amber-300">
                  Aucune note d{"'"}implication. Elle est obligatoire pour une mention ou un lien
                  indirect, et son absence empêche la publication.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Aucune note d{"'"}implication (facultative pour ce rôle).
                </p>
              )}
            </div>
          )}

          {/* Références éditoriales. Les identifiants de décision (ECLI, pourvoi)
              se lisent sur les décisions rattachées, plus bas sur cette page (#545). */}
          {affair.caseNumber && (
            <div className="grid grid-cols-2 gap-4 pt-2 border-t">
              {affair.caseNumber && (
                <div>
                  <p className="text-sm text-muted-foreground">N° de dossier</p>
                  <p className="font-mono text-sm">{affair.caseNumber}</p>
                </div>
              )}
              {affair.court && (
                <div>
                  <p className="text-sm text-muted-foreground">Juridiction</p>
                  <p className="text-sm">{affair.court}</p>
                </div>
              )}
            </div>
          )}

          {/* Le même encart que le public, et pour la même raison : celui d'avant
              ne lisait que le statut, donc il annonçait « la présomption d'innocence
              s'applique » sur la fiche d'une victime. */}
          <AffairStatusNotice status={affair.status} involvement={affair.involvement} />

          <div>
            <p className="text-sm text-muted-foreground mb-1">Description</p>
            <p className="whitespace-pre-wrap">{affair.description}</p>
          </div>
        </CardContent>
      </Card>

      {/* Dossier commun (#1479) : les fiches d'autres personnes nées de la même
          procédure, citées sur la page publique quand elles sont publiées. */}
      <Card>
        <CardHeader>
          <CardTitle>Dossier commun</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {affair.case ? (
            <>
              <Link
                href={`/admin/affaires/dossiers/${affair.case.id}`}
                className="font-medium text-primary hover:underline"
              >
                {affair.case.title}
              </Link>
              <p className="text-sm text-muted-foreground">
                Avec{" "}
                {affair.case.affairs
                  .filter((a) => a.id !== affair.id)
                  .map((a) => a.politician.fullName)
                  .join(", ") || "aucune autre fiche"}
                .
              </p>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                Cette fiche n&apos;appartient à aucun dossier. Rattachez-la seulement si une source
                dit que d&apos;autres personnes relèvent de la même procédure.
              </p>
              <AffairCaseAttach affairId={affair.id} cases={caseOptions} />
            </>
          )}
        </CardContent>
      </Card>

      <AffairRepliesCard
        affairId={affair.id}
        publicUrl={`/affaires/${affair.slug}`}
        publicAffair={affair.publicationStatus === PublicationStatus.PUBLISHED}
        replies={affair.replies.map((reply) => ({
          ...reply,
          receivedAt: reply.receivedAt?.toISOString() ?? null,
          publishedAt: reply.publishedAt?.toISOString() ?? null,
        }))}
      />

      <AffairMonitoringCard affairId={affair.id} panel={monitoringPanel} minDate={tomorrow} />

      <AffairEventsCard
        affairId={affair.id}
        prefill={prefill}
        events={events.map((e) => ({
          ...e,
          date: e.date.toISOString(),
          dateEnd: e.dateEnd?.toISOString() ?? null,
        }))}
      />

      {(affair.sentence || affair.appeal) && (
        <Card>
          <CardHeader>
            <CardTitle>Condamnation</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {affair.sentence && (
              <div>
                <p className="text-sm text-muted-foreground">Peine prononcée</p>
                <p className="font-medium">{affair.sentence}</p>
              </div>
            )}
            {affair.appeal && <Badge variant="outline">Appel en cours</Badge>}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Sources ({affair.sources.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-4">
            {affair.sources.map((source) => (
              <li key={source.id} className="border-b pb-4 last:border-0">
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary hover:underline"
                >
                  {source.title}
                </a>
                <p className="text-sm text-muted-foreground">
                  {source.publisher} &bull; {formatDate(source.publishedAt)}
                </p>
                {source.excerpt && (
                  <blockquote className="mt-2 text-sm italic text-muted-foreground border-l-2 pl-3">
                    {source.excerpt}
                  </blockquote>
                )}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <AffairMergePanel
        affairId={affair.id}
        affairTitle={affair.title}
        affairIsPublished={affair.publicationStatus === "PUBLISHED"}
        siblings={siblings.map((s) => ({
          id: s.id,
          title: s.title,
          status: s.status,
          category: s.category,
          publicationStatus: s.publicationStatus,
          sourceCount: s._count.sources,
        }))}
      />

      <Card>
        <CardContent className="pt-6">
          <CourtDecisionLinks
            affairId={affair.id}
            initialLinks={affair.courtDecisions.map((link) => ({
              id: link.courtDecision.id,
              ecli: link.courtDecision.ecli,
              pourvoiNumber: link.courtDecision.pourvoiNumber,
              court: link.courtDecision.court,
              chamber: link.courtDecision.chamber,
              decisionDate: link.courtDecision.decisionDate?.toISOString() ?? null,
              solution: link.courtDecision.solution,
              sourceUrl: link.courtDecision.sourceUrl,
              linkNotes: link.notes,
            }))}
          />
        </CardContent>
      </Card>

      <Card className="bg-gray-50">
        <CardContent className="pt-6">
          <p className="text-xs text-muted-foreground">
            Créée le {formatDate(affair.createdAt)} &bull; Mise à jour le{" "}
            {formatDate(affair.updatedAt)}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function DeleteButton({ id }: { id: string }) {
  return (
    <form
      action={async () => {
        "use server";
        const { isAuthenticated } = await import("@/lib/auth");
        const { redirect } = await import("next/navigation");
        const { db } = await import("@/lib/db");
        const { resolveProfileTargets } =
          await import("@/lib/politicians/profile-snapshot/request");
        const { refreshProfilesForModeration } =
          await import("@/lib/politicians/profile-snapshot/moderation");

        const authenticated = await isAuthenticated();
        if (!authenticated) {
          redirect("/admin/login");
        }

        // Resolved before the delete: the row and its links disappear with it.
        const profileTargets = await resolveProfileTargets({ affairIds: [id] });
        await db.affair.delete({ where: { id } });
        await refreshProfilesForModeration(
          { politicianIds: profileTargets },
          "admin:affaire-supprimée"
        );
        redirect("/admin/affaires");
      }}
    >
      <Button type="submit" variant="destructive">
        Supprimer
      </Button>
    </form>
  );
}
