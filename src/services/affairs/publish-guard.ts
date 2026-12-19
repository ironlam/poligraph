import { db } from "@/lib/db";
import { reconcileAffairMonitoring } from "@/services/affairs/monitoring/reconcile";
import type { Prisma } from "@/generated/prisma";
import type { Involvement } from "@/types";
import { isHumanReview } from "@/lib/affairs/review-provenance";
import { involvementRequiresNote } from "@/lib/affairs/involvement-note";
import { verdictPostdatesAllSources } from "@/lib/affairs/audit-evidence";

/**
 * Garde de publication des affaires judiciaires (RGPD article 10,
 * invariant I2) : SEUL point de passage autorisé vers PUBLISHED.
 *
 * Toute écriture de `publicationStatus: "PUBLISHED"` sur Affair en dehors de
 * ce module est interdite (garde-fou CI dans code-quality.yml). La
 * publication écrit le couple `verifiedAt` + `verifiedBy` atomiquement :
 * c'est l'invariant de validation éditoriale humaine. `verifiedAt` seul ne
 * vaut pas validation.
 */

/** Valeur conventionnelle de verifiedBy pour la modération (cf. mémoire projet). */
export const VERIFIED_BY_MODERATION = "Poligraph Moderation";

/**
 * Constante à utiliser partout où un auditLog ou un message doit mentionner
 * le statut publié : le garde-fou CI interdit le littéral
 * `publicationStatus: "PUBLISHED"` en contexte d'écriture hors de ce module.
 */
export const PUBLISHED_STATUS = "PUBLISHED" as const;

/**
 * reviewActions valant confirmation d'un rattachement.
 *
 * L'action dit ce qui a été décidé, pas qui l'a décidé : c'est `reviewedBy`, lu par
 * `review-provenance`, qui distingue l'humain de l'assistance.
 */
const CONFIRMING_REVIEW_ACTIONS = ["CONFIRMED", "REASSIGNED", "CREATED_POLITICIAN"] as const;

export type PublishBlockReason =
  | {
      /** Confirmé, mais par une passe assistée : demande une confirmation humaine. */
      code: "ASSISTED_MATCHING_DECISION";
      message: string;
      decisionIds: string[];
    }
  | { code: "NO_SOURCE"; message: string }
  /** The person's profile is hidden by an editorial decision no rule will reverse. */
  | { code: "PROFILE_HELD_BACK"; message: string; politicianId: string }
  | { code: "MISSING_INVOLVEMENT_NOTE"; message: string }
  | { code: "VERDICT_AFTER_ALL_SOURCES"; message: string }
  | {
      code: "UNREVIEWED_MATCHING_DECISION";
      message: string;
      decisionIds: string[];
    };

export class PublishGuardError extends Error {
  readonly affairId: string;
  readonly reasons: PublishBlockReason[];

  constructor(affairId: string, reasons: PublishBlockReason[]) {
    super(`Affaire ${affairId} non publiable : ${reasons.map((r) => r.message).join(" ; ")}`);
    this.name = "PublishGuardError";
    this.affairId = affairId;
    this.reasons = reasons;
  }
}

/**
 * Sous-ensemble structurel du client Prisma utilisé par ce module.
 * Défini manuellement pour être compatible avec db, tx et les mocks de test,
 * sans dépendre des types générés dérivés des extensions de client.
 */
type GuardClient = {
  affair: {
    findUnique: (args: {
      where: Prisma.AffairWhereUniqueInput;
      select: Prisma.AffairSelect;
    }) => Promise<{
      id: string;
      politicianId: string;
      involvement: Involvement;
      involvementNote: string | null;
      verdictDate: Date | null;
      sources: { url: string; publishedAt: Date; sourceType: string }[];
      politician?: { publicationStatus: string; statusOverride: boolean } | null;
    } | null>;
    update: (args: {
      where: Prisma.AffairWhereUniqueInput;
      data: Prisma.AffairUpdateInput;
    }) => Promise<unknown>;
  };
  affairPoliticianDecision: {
    findMany: (args: {
      where: Prisma.AffairPoliticianDecisionWhereInput;
      select: unknown;
    }) => Promise<
      {
        id: string;
        reviewedAt: Date | null;
        reviewedBy: string | null;
        reviewAction: string | null;
        chosenPoliticianId: string | null;
      }[]
    >;
  };
};

/**
 * Vérifie qu'une affaire est publiable. Retourne la liste des raisons de
 * blocage (vide = publiable). Règles :
 *
 * 1. Au moins une Source.
 * 1ter. La fiche de la personne n'est pas retenue par une décision manuelle (statusOverride posé
 *    et statut autre que publié) : dans ce cas la règle automatique ne la publiera pas.
 * 1bis. Si une date de verdict est renseignée, au moins une source indépendante
 *    (hors Wikipedia/Wikidata) publiée à cette date ou après.
 * 2. Aucune décision de matching liée à l'affaire, y compris NO_MATCH, non validée
 *    par un humain. Une décision est validée si et seulement si :
 *    reviewedAt non null, reviewAction confirmant (CONFIRMED, REASSIGNED,
 *    CREATED_POLITICIAN), chosenPoliticianId égal au politicien de l'affaire,
 *    ET `reviewedBy` désignant un humain au sens de `review-provenance`.
 *
 *    Cette dernière condition est le correctif du décalage entre ce que la
 *    garde annonçait et ce qu'elle vérifiait : `reviewedBy non null` acceptait
 *    `auto-triage`, donc une confirmation machine publiait sous un message
 *    promettant un humain. Une décision confirmée par assistance ne bloque plus
 *    pour la même raison qu'une décision jamais regardée : elle sort en
 *    ASSISTED_MATCHING_DECISION, qui dit au modérateur qu'il lui reste à
 *    trancher, pas à tout reprendre.
 *
 * Les décisions sont cherchées par deux chemins : lien direct `affairId`,
 * et fallback sur les décisions orphelines (affairId null) partageant le
 * politicien et une URL de source de l'affaire (sourceRef). Le fallback
 * couvre l'historique antérieur à la liaison systématique de Phase 1.
 */
export async function checkPublishable(
  affairId: string,
  client: GuardClient = db as unknown as GuardClient
): Promise<PublishBlockReason[]> {
  const affair = await client.affair.findUnique({
    where: { id: affairId },
    select: {
      id: true,
      politicianId: true,
      involvement: true,
      involvementNote: true,
      verdictDate: true,
      sources: { select: { url: true, publishedAt: true, sourceType: true } },
      politician: { select: { publicationStatus: true, statusOverride: true } },
    },
  });

  if (!affair) {
    throw new Error(`Affaire introuvable : ${affairId}`);
  }

  const reasons: PublishBlockReason[] = [];

  if (affair.sources.length === 0) {
    reasons.push({
      code: "NO_SOURCE",
      message: "aucune source vérifiable",
    });
  }

  // Publishing an affair normally publishes the person's profile (rule 3c of `determineStatus`).
  // A profile whose status was set by hand is outside that rule: it would stay hidden, and the
  // affair page would link to a profile the site does not list. The profile is published first,
  // by its own explicit gesture. A profile without `statusOverride` keeps the usual behaviour.
  if (
    affair.politician?.statusOverride &&
    affair.politician.publicationStatus !== PUBLISHED_STATUS
  ) {
    reasons.push({
      code: "PROFILE_HELD_BACK",
      message:
        "la fiche de la personne n'est pas publiée et son statut est fixé à la main : la publier d'abord depuis sa fiche",
      politicianId: affair.politicianId,
    });
  }

  // A bare mention or an indirect link must state why the person appears (RGPD art. 10,
  // I3/I5). A victim or a plaintiff is exempt: the involvement type already says it.
  if (involvementRequiresNote(affair.involvement) && !affair.involvementNote?.trim()) {
    reasons.push({
      code: "MISSING_INVOLVEMENT_NOTE",
      message: "note d'implication manquante (obligatoire pour une mention ou un lien indirect)",
    });
  }

  // Same rule as the audit's SOURCES_ANTERIEURES_AU_VERDICT (#571): a verdict no
  // independent source can have reported is not attested by the fiche.
  if (affair.verdictDate && verdictPostdatesAllSources(affair.verdictDate, affair.sources)) {
    reasons.push({
      code: "VERDICT_AFTER_ALL_SOURCES",
      message:
        "la date du verdict est postérieure à toutes les sources : aucune ne peut l'attester",
    });
  }

  const sourceUrls = affair.sources.map((s) => s.url).filter((u) => u.length > 0);

  const decisions = await client.affairPoliticianDecision.findMany({
    where: {
      OR: [
        { affairId: affair.id },
        ...(sourceUrls.length > 0
          ? [
              {
                judgment: { in: ["SAME", "UNDECIDED"] },
                affairId: null,
                chosenPoliticianId: affair.politicianId,
                sourceRef: { in: sourceUrls },
              } satisfies Prisma.AffairPoliticianDecisionWhereInput,
            ]
          : []),
      ],
    },
    select: {
      id: true,
      reviewedAt: true,
      reviewedBy: true,
      reviewAction: true,
      chosenPoliticianId: true,
    },
  });

  // Confirmée pour ce politicien, quelle que soit la main qui l'a fait.
  //
  // `reviewedBy` reste exigé ici : une ligne horodatée sans réviseur est un
  // enregistrement incomplet, pas une revue assistée, et la ranger dans « assisté »
  // laisserait croire que quelqu'un ou quelque chose a tranché.
  const confirmed = (d: (typeof decisions)[number]) =>
    d.reviewedAt !== null &&
    d.reviewedBy !== null &&
    d.reviewAction !== null &&
    (CONFIRMING_REVIEW_ACTIONS as readonly string[]).includes(d.reviewAction) &&
    d.chosenPoliticianId === affair.politicianId;

  const unreviewed = decisions.filter((d) => !confirmed(d));
  const assisted = decisions.filter((d) => confirmed(d) && !isHumanReview(d.reviewedBy));

  if (unreviewed.length > 0) {
    reasons.push({
      code: "UNREVIEWED_MATCHING_DECISION",
      message: `${unreviewed.length} rattachement(s) automatique(s) jamais validé(s)`,
      decisionIds: unreviewed.map((d) => d.id),
    });
  }

  // Séparé volontairement : « personne n'a regardé » et « la machine a dit oui »
  // n'appellent pas le même geste, et les confondre sous un seul message a laissé
  // trois affaires se publier sur une confirmation automatique.
  if (assisted.length > 0) {
    reasons.push({
      code: "ASSISTED_MATCHING_DECISION",
      message: `${assisted.length} rattachement(s) confirmé(s) par l'assistance automatique, à valider par un humain`,
      decisionIds: assisted.map((d) => d.id),
    });
  }

  return reasons;
}

/**
 * Publie une affaire après vérification, dans une transaction unique :
 * re-vérifie puis écrit PUBLISHED + verifiedAt + verifiedBy atomiquement.
 * Lève PublishGuardError (avec raisons typées) si l'affaire n'est pas
 * publiable ; dans ce cas, rien n'est écrit.
 */
export async function assertPublishable(
  affairId: string,
  { verifiedBy }: { verifiedBy: string }
): Promise<void> {
  await db.$transaction(async (tx) => {
    // Same lock as `changeProfilePublication`. Without it, a profile withdrawal and this
    // publication could each pass their check on the other's old state, and leave a published
    // affair on a profile hidden by hand. The owner is read through Prisma and only the
    // profile row is locked in SQL: no raw read of the affair table outside the shared
    // predicates.
    const owner = await tx.affair.findUnique({
      where: { id: affairId },
      select: { politicianId: true },
    });
    if (owner) {
      await tx.$queryRaw`SELECT id FROM "Politician" WHERE id = ${owner.politicianId} FOR UPDATE`;
    }
    const reasons = await checkPublishable(affairId, tx as unknown as GuardClient);
    if (reasons.length > 0) {
      throw new PublishGuardError(affairId, reasons);
    }
    await tx.affair.update({
      where: { id: affairId },
      data: {
        publicationStatus: "PUBLISHED",
        verifiedAt: new Date(),
        verifiedBy,
      },
    });
    await reconcileAffairMonitoring(tx, affairId);
  });
}
