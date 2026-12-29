import { db } from "@/lib/db";
import { AFFAIR_EVENT_TYPE_LABELS, MANDATE_TYPE_LABELS } from "@/config/labels";
import { isVerifiedAffairPressUrl } from "@/config/affair-sources";
import { checkEventPublishable, checkEventShape } from "@/lib/affairs/events/guard";
import { findHomonyms } from "@/lib/politicians/homonyms";
import { formatPublicId } from "@/lib/public-ids/format";
import { PLM_PARENT_COMMUNES } from "@/lib/fiche-import/prepare";
import {
  AFFAIR_DIFF_FIELDS,
  diffAffair,
  diffEvent,
  diffMandate,
  eventKey,
  importMandateKey,
  isKnownSource,
  matchAffair,
  partialDateString,
  storedMandateKey,
  type AffairDiffField,
  type StoredEvent,
  type StoredMandate,
} from "@/lib/fiche-import/diff";
import { isExistingPolitician, type FicheImport } from "@/lib/fiche-import/schema";
import type {
  FicheImportChange,
  FicheImportHomonym,
  FicheImportReport,
  FicheImportTarget,
} from "@/types/fiche-import";
import type { AffairEventType, MandateType } from "@/generated/prisma";

/** Rows read on one profile: one person's record, never a bulk (measured 2026-12-29). */
const PROFILE_ROWS_LIMIT = 300;

export type MandatePlan =
  | { action: "create" }
  | { action: "unchanged" }
  | { action: "update"; mandateId: string; expectedUpdatedAt: string };

export type EventPlan =
  | { action: "create" }
  | { action: "unchanged" | "manual" }
  | { action: "update"; eventId: string };

export type AffairPlan = {
  /** null: a new affair. */
  existing: { id: string; slug: string; published: boolean } | null;
  /** Changed fields, written only on a draft. */
  fields: AffairDiffField[];
  /** Indexes of the JSON sources the affair does not hold yet. */
  newSources: number[];
  events: EventPlan[];
};

/** What the write needs from the reading, so the two cannot disagree. */
export type FicheImportResolved = {
  existing: { id: string; slug: string } | null;
  party: { id: string; shortName: string } | null;
  mandates: MandatePlan[];
  affairs: AffairPlan[];
};

export type FicheImportAnalysis = {
  report: FicheImportReport;
  resolved: FicheImportResolved;
};

const PUBLIC_ID = /^PG-?(\d{1,9})$/i;

async function findExisting(ref: string) {
  const select = {
    id: true,
    slug: true,
    publicId: true,
    fullName: true,
    publicationStatus: true,
  } as const;
  const publicId = PUBLIC_ID.exec(ref);
  if (publicId) {
    return db.politician.findUnique({
      where: { publicId: formatPublicId("PG", Number(publicId[1])) },
      select,
    });
  }
  return db.politician.findUnique({ where: { slug: ref.toLowerCase() }, select });
}

function homonymView(h: Awaited<ReturnType<typeof findHomonyms>>[number]): FicheImportHomonym {
  return {
    id: h.id,
    publicId: h.publicId,
    slug: h.slug,
    fullName: h.fullName,
    birthDate: h.birthDate?.toISOString().slice(0, 10) ?? null,
    birthPlace: h.birthPlace,
    publicationStatus: h.publicationStatus,
    party: h.party?.shortName ?? h.party?.name ?? null,
    mandates: h.mandates.map((m) => {
      const label = MANDATE_TYPE_LABELS[m.type as MandateType] ?? m.type;
      const place = m.commune ? ` (${m.commune.name})` : "";
      return `${label}${place}${m.isCurrent ? ", en cours" : ""}`;
    }),
  };
}

const AFFAIR_SELECT = {
  id: true,
  publicId: true,
  slug: true,
  publicationStatus: true,
  ...Object.fromEntries(AFFAIR_DIFF_FIELDS.map((field) => [field, true])),
  sources: { select: { url: true } },
  events: {
    select: {
      id: true,
      type: true,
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
      status: true,
    },
  },
} as const;

type LoadedAffair = {
  id: string;
  publicId: string | null;
  slug: string;
  title: string;
  publicationStatus: string;
  sources: Array<{ url: string }>;
  events: StoredEvent[];
} & Record<AffairDiffField, unknown>;

async function loadProfile(politicianId: string, types: string[]) {
  const [mandates, affairs] = await Promise.all([
    types.length
      ? db.mandate.findMany({
          where: { politicianId, type: { in: types as MandateType[] } },
          select: {
            id: true,
            type: true,
            title: true,
            institution: true,
            departmentCode: true,
            startDate: true,
            endDate: true,
            endDatePrecision: true,
            isCurrent: true,
            officialUrl: true,
            updatedAt: true,
            localData: { select: { communeId: true, regionCode: true, epciSiren: true } },
          },
          take: PROFILE_ROWS_LIMIT,
        })
      : Promise.resolve([]),
    db.affair.findMany({
      where: { politicianId },
      select: AFFAIR_SELECT,
      take: PROFILE_ROWS_LIMIT,
    }) as unknown as Promise<LoadedAffair[]>,
  ]);
  return { mandates: mandates as StoredMandate[], affairs };
}

/**
 * Reads everything an import touches and says, before anything is written, what would be
 * created, what would change (before and after), what stays as it is, and what blocks.
 * Read-only: the screen calls it on every check, and the write calls it again under the same
 * rules, so what is written is what the latest reading planned.
 */
export async function analyzeFicheImport(
  input: FicheImport,
  notices: string[] = []
): Promise<FicheImportAnalysis> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const changes: FicheImportChange[] = [];
  const resolved: FicheImportResolved = { existing: null, party: null, mandates: [], affairs: [] };
  let target: FicheImportTarget | null = null;

  // --- The person -------------------------------------------------------------------------
  const politician = input.politician;
  if (isExistingPolitician(politician)) {
    const found = await findExisting(politician.existing);
    if (!found) {
      errors.push(
        `politician : aucune fiche « ${politician.existing} » (poligraphId PG-000123 ou slug).`
      );
    } else {
      resolved.existing = { id: found.id, slug: found.slug };
      target = {
        kind: "existing",
        id: found.id,
        publicId: found.publicId,
        fullName: found.fullName,
        publicationStatus: found.publicationStatus,
      };
    }
  } else {
    const homonyms = await findHomonyms(db, politician.firstName, politician.lastName);
    target = {
      kind: "new",
      fullName: `${politician.firstName.trim()} ${politician.lastName.trim()}`,
      homonyms: homonyms.map(homonymView),
    };
    if (politician.party) {
      const ref = politician.party.ref;
      const parties = await db.party.findMany({
        where: { OR: [{ shortName: { equals: ref, mode: "insensitive" } }, { slug: ref }] },
        select: { id: true, shortName: true },
        take: 2,
      });
      if (parties.length === 0) {
        errors.push(`politician › party : aucun parti « ${ref} » (sigle ou slug).`);
      } else if (parties.length > 1) {
        errors.push(`politician › party : « ${ref} » désigne plusieurs partis, donnez le slug.`);
      } else {
        resolved.party = parties[0]!;
      }
      const { startDate, endDate } = politician.party;
      if (startDate && endDate && startDate >= endDate) {
        errors.push("politician › party : la date de début doit précéder la date de fin.");
      }
    }
  }

  const profile = resolved.existing
    ? await loadProfile(resolved.existing.id, [...new Set(input.mandates.map((m) => m.type))])
    : { mandates: [] as StoredMandate[], affairs: [] as LoadedAffair[] };

  // --- Mandates ---------------------------------------------------------------------------
  const communeIds = [
    ...new Set(input.mandates.flatMap((m) => (m.communeId ? [m.communeId] : []))),
  ];
  const known = communeIds.length
    ? new Set(
        (
          await db.commune.findMany({
            where: { id: { in: communeIds } },
            select: { id: true },
          })
        ).map((c) => c.id)
      )
    : new Set<string>();
  const storedMandates = new Map(profile.mandates.map((m) => [storedMandateKey(m), m]));

  input.mandates.forEach((mandate, index) => {
    const where = `mandat ${index + 1}`;
    const label = `${MANDATE_TYPE_LABELS[mandate.type as MandateType] ?? mandate.type} : ${mandate.title} (début ${mandate.startDate})`;
    if (mandate.communeId && !known.has(mandate.communeId)) {
      errors.push(`${where} : aucune commune ne porte le code INSEE ${mandate.communeId}.`);
    }
    if (
      mandate.type === "MAIRE" &&
      mandate.communeId &&
      PLM_PARENT_COMMUNES.has(mandate.communeId)
    ) {
      warnings.push(
        `${where} : MAIRE sur ${mandate.communeId} fera apparaître la personne comme maire de toute la ville. Pour un maire d'arrondissement ou de secteur, utilisez MAIRE_ARRONDISSEMENT.`
      );
    }

    const key = importMandateKey(mandate);
    const stored = key ? storedMandates.get(key) : undefined;
    if (!stored) {
      resolved.mandates.push({ action: "create" });
      changes.push({ scope: "mandat", label, action: "create", fields: [] });
      return;
    }
    const fields = diffMandate(stored, mandate);
    if (fields.length === 0) {
      resolved.mandates.push({ action: "unchanged" });
      changes.push({ scope: "mandat", label, action: "unchanged", fields });
      return;
    }
    if (!mandate.correctionReason) {
      errors.push(
        `${where} : ce mandat existe déjà et diffère (${fields.map((f) => f.field).join(", ")}). Ajoutez un motif "correctionReason" (10 caractères au moins), comme dans l'admin.`
      );
    }
    resolved.mandates.push({
      action: "update",
      mandateId: stored.id,
      expectedUpdatedAt: stored.updatedAt.toISOString(),
    });
    changes.push({ scope: "mandat", label, action: "update", fields });
  });

  // --- Affairs ----------------------------------------------------------------------------
  let sources = 0;
  let events = 0;
  const claimed = new Set<string>();
  input.affairs.forEach((affair, a) => {
    const where = `affaire ${a + 1}`;
    sources += affair.sources.length;
    events += affair.events.length;

    const { match, by } = matchAffair(affair, profile.affairs);
    if (affair.existing && !resolved.existing) {
      errors.push(`${where} : "existing" ne vaut que pour une fiche existante.`);
    } else if (affair.existing && !match) {
      errors.push(`${where} : aucune affaire « ${affair.existing} » sur cette fiche.`);
    }
    if (match && claimed.has(match.id)) {
      errors.push(`${where} : désigne la même affaire qu'une autre entrée du JSON.`);
    }
    if (match) claimed.add(match.id);

    const published = match ? match.publicationStatus !== "DRAFT" : false;
    const affairFields = match ? diffAffair(match, affair) : [];
    const plan: AffairPlan = {
      existing: match ? { id: match.id, slug: match.slug, published } : null,
      fields: published ? [] : (affairFields.map((f) => f.field) as AffairDiffField[]),
      newSources: [],
      events: [],
    };

    if (!match) {
      changes.push({ scope: "affaire", label: affair.title, action: "create", fields: [] });
    } else if (affairFields.length === 0) {
      changes.push({
        scope: "affaire",
        label: match.title,
        action: "unchanged",
        fields: [],
        note: by === "title" ? "reconnue par son titre" : undefined,
      });
    } else if (published) {
      changes.push({
        scope: "affaire",
        label: match.title,
        action: "manual",
        fields: affairFields,
        note: "affaire publiée : à reporter dans son édition",
        href: `/admin/affaires/${match.id}/edit`,
      });
    } else {
      changes.push({
        scope: "affaire",
        label: match.title,
        action: "update",
        fields: affairFields,
        note: by === "title" ? "reconnue par son titre" : undefined,
      });
    }

    const storedUrls = match ? match.sources.map((s) => s.url) : [];
    affair.sources.forEach((source, s) => {
      if (!isVerifiedAffairPressUrl(source.url)) {
        warnings.push(
          `${where} › source ${s + 1} : ${new URL(source.url).hostname} n'est pas dans la liste des médias admis pour une affaire.`
        );
      }
      const label = `${affair.title} › ${source.publisher} : ${source.title}`;
      if (match && isKnownSource(source.url, storedUrls)) {
        changes.push({ scope: "source", label, action: "unchanged", fields: [] });
      } else {
        if (match) plan.newSources.push(s);
        changes.push({ scope: "source", label, action: "create", fields: [] });
      }
    });

    const storedEvents = new Map((match?.events ?? []).map((e) => [eventKey(e), e]));
    affair.events.forEach((event, e) => {
      const at = `${where} › étape ${e + 1}`;
      const shape = checkEventShape(event);
      for (const message of shape) errors.push(`${at} : ${message}`);
      const shapeSet = new Set(shape);
      for (const message of checkEventPublishable(event)) {
        if (!shapeSet.has(message)) warnings.push(`${at} (avant publication) : ${message}`);
      }

      const typeLabel = AFFAIR_EVENT_TYPE_LABELS[event.type as AffairEventType] ?? event.type;
      const label = `${affair.title} › ${typeLabel} (${partialDateString(event.date, event.datePrecision)})`;
      const stored = storedEvents.get(eventKey(event));
      if (!stored) {
        plan.events.push({ action: "create" });
        changes.push({ scope: "étape", label, action: "create", fields: [] });
        return;
      }
      const fields = diffEvent(stored, event);
      if (fields.length === 0) {
        plan.events.push({ action: "unchanged" });
        changes.push({ scope: "étape", label, action: "unchanged", fields });
      } else if (stored.status !== "DRAFT") {
        plan.events.push({ action: "manual" });
        changes.push({
          scope: "étape",
          label,
          action: "manual",
          fields,
          note: "étape publiée : à corriger depuis la page de l'affaire",
          href: `/admin/affaires/${match!.id}`,
        });
      } else {
        plan.events.push({ action: "update", eventId: stored.id });
        changes.push({ scope: "étape", label, action: "update", fields });
      }
    });

    resolved.affairs.push(plan);
  });

  const writes = changes.filter((c) => c.action === "create" || c.action === "update").length;
  if (target?.kind === "existing" && writes === 0 && errors.length === 0) {
    errors.push(
      changes.some((c) => c.action === "manual")
        ? "Rien à écrire : les seules différences portent sur des éléments publiés, à reporter à la main."
        : "Rien à écrire : la fiche est déjà à jour."
    );
  }

  return {
    report: {
      notices,
      errors,
      warnings,
      target,
      changes,
      counts: {
        mandates: input.mandates.length,
        affairs: input.affairs.length,
        sources,
        events,
      },
    },
    resolved,
  };
}
