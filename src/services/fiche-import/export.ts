import { db } from "@/lib/db";
import { partialDateString } from "@/lib/fiche-import/diff";
import {
  FICHE_IMPORT_FORMAT,
  FICHE_IMPORT_LIMITS,
  formatImportIssues,
  importAffairSchema,
  importMandateSchema,
} from "@/lib/fiche-import/schema";
import { LOCAL_MANDATE_FORM_TYPES } from "@/lib/security/schemas/mandate";
import type { MandateType } from "@/generated/prisma";

export type FicheExport = {
  /** Pretty-printed JSON, ready for the import screen. */
  text: string;
  fullName: string;
  /** What the export left out, and why. Absent from the JSON means unchanged at re-import. */
  notes: string[];
};

/** Drops null, undefined and empty strings: the import reads an absent field as "keep". */
function compact<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== null && v !== undefined && v !== "")
  ) as Partial<T>;
}

const day = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);

/**
 * A profile as an import file: its local mandates and its affairs with sources and chronology,
 * each affair named by its poligraphId so a re-import updates it instead of creating another.
 * Each exported item passes the import's own schema, so the file re-imports as is; an item that
 * would not (a mandate without an https source, for instance) is left out and named in `notes`.
 */
export async function exportFiche(politicianId: string): Promise<FicheExport | null> {
  const politician = await db.politician.findUnique({
    where: { id: politicianId },
    select: { publicId: true, slug: true, fullName: true },
  });
  if (!politician) return null;

  const [mandates, affairs] = await Promise.all([
    db.mandate.findMany({
      where: { politicianId, type: { in: [...LOCAL_MANDATE_FORM_TYPES] as MandateType[] } },
      orderBy: { startDate: "asc" },
      take: FICHE_IMPORT_LIMITS.mandates + 1,
      select: {
        type: true,
        title: true,
        institution: true,
        departmentCode: true,
        startDate: true,
        startDatePrecision: true,
        endDate: true,
        endDatePrecision: true,
        isCurrent: true,
        sourceUrl: true,
        officialUrl: true,
        localData: { select: { communeId: true, regionCode: true, epciSiren: true } },
      },
    }),
    db.affair.findMany({
      where: { politicianId },
      orderBy: { createdAt: "asc" },
      take: FICHE_IMPORT_LIMITS.affairs + 1,
      select: {
        publicId: true,
        slug: true,
        title: true,
        description: true,
        status: true,
        category: true,
        jurisdictionOrder: true,
        involvement: true,
        involvementNote: true,
        subjectLabel: true,
        subjectKind: true,
        subjectNote: true,
        isRelatedToMandate: true,
        factsDate: true,
        startDate: true,
        verdictDate: true,
        court: true,
        caseNumber: true,
        sentence: true,
        appeal: true,
        prisonMonths: true,
        prisonFirmMonths: true,
        fineAmount: true,
        ineligibilityMonths: true,
        ineligibilityFirmMonths: true,
        communityService: true,
        otherSentence: true,
        sources: {
          orderBy: { publishedAt: "asc" },
          take: FICHE_IMPORT_LIMITS.sourcesPerAffair,
          select: {
            url: true,
            title: true,
            publisher: true,
            publishedAt: true,
            excerpt: true,
            sourceType: true,
          },
        },
        events: {
          orderBy: { date: "asc" },
          take: FICHE_IMPORT_LIMITS.eventsPerAffair,
          select: {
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
          },
        },
      },
    }),
  ]);

  const notes: string[] = [];
  if (mandates.length > FICHE_IMPORT_LIMITS.mandates) {
    notes.push(`Seuls les ${FICHE_IMPORT_LIMITS.mandates} premiers mandats locaux sont exportés.`);
  }
  if (affairs.length > FICHE_IMPORT_LIMITS.affairs) {
    notes.push(`Seules les ${FICHE_IMPORT_LIMITS.affairs} premières affaires sont exportées.`);
  }

  const exportedMandates: unknown[] = [];
  for (const m of mandates.slice(0, FICHE_IMPORT_LIMITS.mandates)) {
    const candidate = compact({
      type: m.type,
      title: m.title,
      institution: m.institution,
      communeId: m.localData?.communeId,
      departmentCode: m.departmentCode,
      regionCode: m.localData?.regionCode,
      epciSiren: m.localData?.epciSiren,
      startDate: partialDateString(m.startDate, m.startDatePrecision),
      endDate: m.endDate ? partialDateString(m.endDate, m.endDatePrecision) : null,
      isCurrent: m.isCurrent,
      sourceUrl: m.sourceUrl,
      officialUrl: m.officialUrl,
    });
    const parsed = importMandateSchema.safeParse(candidate);
    if (parsed.success) exportedMandates.push(candidate);
    else notes.push(`Mandat « ${m.title} » non exporté : ${formatImportIssues(parsed.error)[0]}`);
  }

  const exportedAffairs: unknown[] = [];
  for (const a of affairs.slice(0, FICHE_IMPORT_LIMITS.affairs)) {
    const candidate = {
      existing: a.publicId ?? a.slug,
      ...compact({
        title: a.title,
        description: a.description,
        status: a.status,
        category: a.category,
        jurisdictionOrder: a.jurisdictionOrder,
        involvement: a.involvement,
        involvementNote: a.involvementNote,
        subjectLabel: a.subjectLabel,
        subjectKind: a.subjectKind,
        subjectNote: a.subjectNote,
        isRelatedToMandate: a.isRelatedToMandate,
        factsDate: day(a.factsDate),
        startDate: day(a.startDate),
        verdictDate: day(a.verdictDate),
        court: a.court,
        caseNumber: a.caseNumber,
        sentence: a.sentence,
        appeal: a.appeal,
        prisonMonths: a.prisonMonths,
        prisonFirmMonths: a.prisonFirmMonths,
        fineAmount: a.fineAmount === null ? null : Number(a.fineAmount),
        ineligibilityMonths: a.ineligibilityMonths,
        ineligibilityFirmMonths: a.ineligibilityFirmMonths,
        communityService: a.communityService,
        otherSentence: a.otherSentence,
      }),
      sources: a.sources.map((s) =>
        compact({
          url: s.url,
          title: s.title,
          publisher: s.publisher,
          publishedAt: day(s.publishedAt),
          excerpt: s.excerpt,
          sourceType: s.sourceType,
        })
      ),
      events: a.events.map((e) =>
        compact({
          type: e.type,
          date: partialDateString(e.date, e.datePrecision),
          dateEnd: e.dateEnd ? partialDateString(e.dateEnd, e.datePrecision) : null,
          occurrence: e.occurrence,
          outcome: e.outcome,
          title: e.title,
          court: e.court,
          description: e.description,
          sourceUrl: e.sourceUrl,
          sourceTitle: e.sourceTitle,
          sourceKind: e.sourceKind,
          incidental: e.incidental || null,
          corroborationUrl: e.corroborationUrl,
        })
      ),
    };
    const parsed = importAffairSchema.safeParse(candidate);
    if (parsed.success) exportedAffairs.push(candidate);
    else notes.push(`Affaire « ${a.title} » non exportée : ${formatImportIssues(parsed.error)[0]}`);
  }

  const fiche = {
    format: FICHE_IMPORT_FORMAT,
    politician: { existing: politician.publicId ?? politician.slug },
    mandates: exportedMandates,
    affairs: exportedAffairs,
  };
  return { text: JSON.stringify(fiche, null, 2), fullName: politician.fullName, notes };
}
