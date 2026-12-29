import { db } from "@/lib/db";
import { MANDATE_TYPE_LABELS } from "@/config/labels";
import { isVerifiedAffairPressUrl } from "@/config/affair-sources";
import { checkEventPublishable, checkEventShape } from "@/lib/affairs/events/guard";
import { findHomonyms } from "@/lib/politicians/homonyms";
import { formatPublicId } from "@/lib/public-ids/format";
import { parsePartialDate } from "@/lib/mandates/dates";
import { PLM_PARENT_COMMUNES } from "@/lib/fiche-import/prepare";
import { isExistingPolitician, type FicheImport } from "@/lib/fiche-import/schema";
import type {
  FicheImportHomonym,
  FicheImportReport,
  FicheImportTarget,
} from "@/types/fiche-import";
import type { MandateType } from "@/generated/prisma";

/** What the write needs from the reading, so the two cannot disagree. */
export type FicheImportResolved = {
  existing: { id: string; slug: string } | null;
  party: { id: string; shortName: string } | null;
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

/**
 * Reads everything an import touches and says, before anything is written, what would be
 * created, what blocks and what deserves a look. Read-only: the screen calls it on every check,
 * and the write calls it again under the same rules.
 */
export async function analyzeFicheImport(
  input: FicheImport,
  notices: string[] = []
): Promise<FicheImportAnalysis> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const resolved: FicheImportResolved = { existing: null, party: null };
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

  input.mandates.forEach((mandate, index) => {
    const where = `mandat ${index + 1}`;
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
  });

  if (resolved.existing && input.mandates.length > 0) {
    const held = await db.mandate.findMany({
      where: {
        politicianId: resolved.existing.id,
        type: { in: [...new Set(input.mandates.map((m) => m.type))] },
      },
      select: { type: true, startDate: true, localData: { select: { communeId: true } } },
      take: 200,
    });
    input.mandates.forEach((mandate, index) => {
      const duplicate = held.some(
        (h) =>
          h.type === mandate.type &&
          h.startDate.getTime() === parsePartialDate(mandate.startDate)?.date.getTime() &&
          (h.localData?.communeId ?? null) === (mandate.communeId ?? null)
      );
      if (duplicate) {
        errors.push(
          `mandat ${index + 1} : déjà enregistré sur la fiche à cette date de début. Retirez-le du JSON.`
        );
      }
    });
  }

  // --- Affairs ----------------------------------------------------------------------------
  const existingTitles = resolved.existing
    ? new Set(
        (
          await db.affair.findMany({
            where: { politicianId: resolved.existing.id },
            select: { title: true },
            take: 200,
          })
        ).map((a) => a.title.trim().toLowerCase())
      )
    : new Set<string>();

  let sources = 0;
  let events = 0;
  input.affairs.forEach((affair, a) => {
    const where = `affaire ${a + 1}`;
    sources += affair.sources.length;
    events += affair.events.length;
    if (existingTitles.has(affair.title.trim().toLowerCase())) {
      warnings.push(`${where} : la fiche a déjà une affaire de ce titre, doublon possible.`);
    }
    affair.sources.forEach((source, s) => {
      if (!isVerifiedAffairPressUrl(source.url)) {
        warnings.push(
          `${where} › source ${s + 1} : ${new URL(source.url).hostname} n'est pas dans la liste des médias admis pour une affaire.`
        );
      }
      if (!/^\d{4}-\d{2}-\d{2}/.test(source.publishedAt)) {
        errors.push(`${where} › source ${s + 1} : publishedAt attendu au format AAAA-MM-JJ.`);
      }
    });
    affair.events.forEach((event, e) => {
      const at = `${where} › étape ${e + 1}`;
      const shape = checkEventShape(event);
      for (const message of shape) errors.push(`${at} : ${message}`);
      const shapeSet = new Set(shape);
      for (const message of checkEventPublishable(event)) {
        if (!shapeSet.has(message)) warnings.push(`${at} (avant publication) : ${message}`);
      }
    });
  });

  if (target?.kind === "existing" && input.mandates.length === 0 && input.affairs.length === 0) {
    errors.push("Rien à importer : ajoutez au moins un mandat ou une affaire.");
  }

  return {
    report: {
      notices,
      errors,
      warnings,
      target,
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
