import { z } from "zod";

/**
 * The parts of a HATVP directory entry ("répertoire des représentants d'intérêts", open data,
 * Licence Ouverte) that Poligraph keeps. Read from agora_repertoire_opendata.json, one
 * `publications[]` entry at a time. Contacts, addresses, officers and staff are never read: they
 * name private persons and nothing here needs them.
 */

const ActivitySchema = z.object({
  publicationCourante: z.object({
    identifiantFiche: z.string().min(1),
    objet: z.string(),
    publicationDate: z.string().optional(),
  }),
});

const ExerciseSchema = z.object({
  publicationCourante: z.object({
    dateDebut: z.string().optional(),
    dateFin: z.string().optional(),
    activites: z.array(ActivitySchema).optional().nullable(),
  }),
});

export const HatvpPublicationSchema = z.object({
  identifiantNational: z.string().min(1),
  typeIdentifiantNational: z.string().min(1),
  denomination: z.string().min(1),
  nomUsage: z.string().optional().nullable(),
  categorieOrganisation: z.object({ label: z.string() }).optional().nullable(),
  datePremierePublication: z.string().optional().nullable(),
  // Required: a renamed or missing key makes the entry unreadable (counted as invalid) rather than
  // an organisation with no activity.
  exercices: z.array(ExerciseSchema),
});

export type HatvpPublication = z.infer<typeof HatvpPublicationSchema>;

export interface RegistryActivity {
  ficheId: string;
  object: string;
  publishedAt: Date | null;
  exerciseStart: Date | null;
  exerciseEnd: Date | null;
}

export interface RegistryOrganization {
  nationalIdType: string;
  nationalId: string;
  name: string;
  category: string | null;
  firstPublishedAt: Date | null;
  activities: RegistryActivity[];
}

/** "15/03/2024 à 15:58:39", "13/02/2025 09:39:12" or "01-01-2026" → a UTC date, or null. */
export function parseHatvpDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const match = /^(\d{2})[/-](\d{2})[/-](\d{4})(?:\D+(\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(
    value.trim()
  );
  if (!match) return null;
  const [, dd, mm, yyyy, hh = "00", mi = "00", ss = "00"] = match;
  const date = new Date(`${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Public page of an organisation on hatvp.fr. */
export function hatvpOrganizationUrl(nationalId: string): string {
  return `https://www.hatvp.fr/fiche-organisation/?organisation=${encodeURIComponent(nationalId)}`;
}

/**
 * The directory copies the name from the Sirene register. A self-employed person who opposed the
 * publication of their identity there ("diffusion partielle") comes out as "[ND] [ND]" (non
 * diffusé). The name stays as the source gives it in base; pages show a label instead.
 */
/** Shared with the SQL that sorts these names last (Postgres reads the same syntax). */
export const UNDISCLOSED_NAME_PATTERN = String.raw`^(?:\s*\[ND\]\s*)+$`;
const UNDISCLOSED_NAME = new RegExp(UNDISCLOSED_NAME_PATTERN);

export function isUndisclosedOrganizationName(name: string): boolean {
  return UNDISCLOSED_NAME.test(name);
}

/** Name for a public page: the category and a plain "nom non diffusé" in place of "[ND]". */
export function organizationDisplayName(name: string, category: string | null): string {
  if (!isUndisclosedOrganizationName(name)) return name;
  return category ? `${category} (nom non diffusé)` : "Nom non diffusé";
}

/** One directory entry, or null when it lacks what identifies an organisation. */
export function toRegistryOrganization(raw: unknown): RegistryOrganization | null {
  const parsed = HatvpPublicationSchema.safeParse(raw);
  if (!parsed.success) return null;
  const p = parsed.data;
  const activities: RegistryActivity[] = [];
  for (const exercise of p.exercices) {
    const ex = exercise.publicationCourante;
    const exerciseStart = parseHatvpDate(ex.dateDebut);
    const exerciseEnd = parseHatvpDate(ex.dateFin);
    for (const activity of ex.activites ?? []) {
      const a = activity.publicationCourante;
      activities.push({
        ficheId: a.identifiantFiche,
        object: a.objet.trim(),
        publishedAt: parseHatvpDate(a.publicationDate),
        exerciseStart,
        exerciseEnd,
      });
    }
  }
  return {
    nationalIdType: p.typeIdentifiantNational,
    nationalId: p.identifiantNational,
    name: p.denomination.trim(),
    category: p.categorieOrganisation?.label ?? null,
    firstPublishedAt: parseHatvpDate(p.datePremierePublication),
    activities,
  };
}

/**
 * Past this share of organisations gone from one run to the next, the run writes nothing: a
 * truncated or reshaped file must not date thousands of organisations as gone.
 */
export const MAX_GONE_SHARE = 0.05;
/** A file with fewer organisations than this is not the directory (3,983 on 2027-01-01). */
export const MIN_REGISTRY_ORGANIZATIONS = 1000;
/**
 * A file with fewer declared activities than this has lost them (113,631 on 2027-01-01): a renamed
 * `activites` key would otherwise read as organisations that declared nothing, and date every
 * stored activity as gone.
 */
export const MIN_REGISTRY_ACTIVITIES = 20_000;

export function assertRegistryShape(shape: {
  seen: number;
  invalid: number;
  activities: number;
  known: number;
  gone: number;
}): void {
  const { seen, invalid, activities, known, gone } = shape;
  if (seen < MIN_REGISTRY_ORGANIZATIONS) {
    throw new Error(`Répertoire HATVP : ${seen} organisations lues, fichier incomplet ou changé`);
  }
  if (invalid > seen * MAX_GONE_SHARE) {
    throw new Error(`Répertoire HATVP : ${invalid} entrées illisibles sur ${seen}, forme changée`);
  }
  if (activities < MIN_REGISTRY_ACTIVITIES) {
    throw new Error(`Répertoire HATVP : ${activities} actions lues, forme changée`);
  }
  if (known > 0 && gone > known * MAX_GONE_SHARE) {
    throw new Error(
      `Répertoire HATVP : ${gone} organisations disparues sur ${known} (> ${MAX_GONE_SHARE * 100} %), rien n'est écrit`
    );
  }
}
