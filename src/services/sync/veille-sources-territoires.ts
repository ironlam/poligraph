/**
 * Weekly watch of the sources behind the territory pages (communes, departments, regions,
 * intercommunalities). Read-only: it compares the date of each producer's latest publication with
 * what Poligraph holds, and counts the drafts waiting for a review. It writes nothing in the
 * database and triggers nothing downstream: every territory import stays a manual run that writes
 * a draft (see the scripts named in each finding).
 *
 * Each source is read on its own: an unreachable producer becomes a line of the report, never a
 * failed run.
 */
import { USER_AGENT } from "@/config/site";
import {
  COMPTES_DATASETS,
  COMPTES_DERNIER_EXERCICE,
  type ComptesScale,
} from "@/config/territoire-comptes";
import { intercommunalitesFileUrl } from "@/config/intercommunalites";
import { TERRITOIRES_SOURCES } from "@/config/territoires-sources";
import { db } from "@/lib/db";

const RNE_DATASET_API = "https://www.data.gouv.fr/api/1/datasets/repertoire-national-des-elus-1/";
/** The RNE files Poligraph imports (maires and the four councils). */
const RNE_FILES =
  /^elus-(maires-mai|conseillers-(municipaux-cm|communautaires-epci|departementaux-cd|regionaux-cr))\.csv$/;
const EAU_DATASET_API = "https://www.data.gouv.fr/api/1/datasets/5cf8d9ed8b4c4110294c841d/";
const COMPTES_ECHELLE_LABEL: Record<ComptesScale, string> = {
  COM: "communes",
  DEP: "départements",
  REG: "régions",
  EPCI: "intercommunalités",
};
const OFGL_HISTORY_API =
  "https://data.ofgl.fr/api/explore/v2.1/catalog/datasets/historique-maj-jeux-donnees/records";
/** INSEE single-year age table of a census year (Melodi API): answers 200 once published. */
const inseeAgeFileUrl = (year: number) =>
  `https://api.insee.fr/melodi/file/DS_RP_TD_POPULATION_AGESEX_PRINC/DS_RP_TD_POPULATION_AGESEX_PRINC_${year}_CSV_FR`;

export interface VeilleSourceCheck {
  label: string;
  /** Day (YYYY-MM-DD) of the producer's latest publication, or of the edition found. */
  sourceDate: string | null;
  /** Day of what Poligraph holds (register date, import date), null when nothing is held. */
  heldDate: string | null;
  /** What to run, and where to review, when the source is newer. */
  action: string;
  /** Set when the producer could not be read. */
  error?: string;
}

export interface VeilleReview {
  label: string;
  count: number;
  /** Day of the oldest item waiting. */
  since: string | null;
  adminPath: string;
}

export interface VeilleReport {
  newer: VeilleSourceCheck[];
  upToDate: VeilleSourceCheck[];
  unreadable: VeilleSourceCheck[];
  reviews: VeilleReview[];
}

const day = (d: Date | string | null | undefined): string | null =>
  d ? new Date(d).toISOString().slice(0, 10) : null;

/** Pure: sorts the checks. A source is newer only when both days are known and it is later. */
export function classifyVeille(checks: VeilleSourceCheck[], reviews: VeilleReview[]): VeilleReport {
  const report: VeilleReport = { newer: [], upToDate: [], unreadable: [], reviews: [] };
  for (const c of checks) {
    if (c.error || !c.sourceDate) report.unreadable.push(c);
    else if (!c.heldDate || c.sourceDate > c.heldDate) report.newer.push(c);
    else report.upToDate.push(c);
  }
  report.reviews = reviews.filter((r) => r.count > 0);
  return report;
}

/** Items that ask for a person this week: a newer source or a draft waiting. */
export function findingsOf(report: VeilleReport): number {
  return report.newer.length + report.reviews.length;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/**
 * Whether a file is published. Only a definitive "absent" answer means no: every other failure
 * (429, 503, network) throws, so the source is reported unreadable rather than up to date.
 * `absent` is the producer's own answer for a file that does not exist, read on 2026-12-26:
 * 400 on the INSEE Melodi API, 500 on insee.fr/fr/statistiques/fichier.
 */
async function exists(url: string, absent: readonly number[]): Promise<boolean> {
  const res = await fetch(url, { method: "HEAD", headers: { "User-Agent": USER_AGENT } });
  if (res.ok) return true;
  if (absent.includes(res.status)) return false;
  throw new Error(`HTTP ${res.status}`);
}
const MELODI_ABSENT = [400, 404] as const;
const INSEE_FICHIER_ABSENT = [404, 500] as const;

async function check(
  base: Omit<VeilleSourceCheck, "sourceDate" | "heldDate">,
  read: () => Promise<{ sourceDate: string | null; heldDate: string | null }>
): Promise<VeilleSourceCheck> {
  try {
    return { ...base, ...(await read()) };
  } catch (error) {
    return {
      ...base,
      sourceDate: null,
      heldDate: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

interface DataGouvDataset {
  resources: { title: string; last_modified: string }[];
}

/** Latest import day of the repère batches of the given source URLs. */
async function lastImportOf(resourceUrls: string[]): Promise<string | null> {
  const last = await db.repereImport.findFirst({
    where: { source: { resourceUrl: { in: resourceUrls } } },
    orderBy: { importedAt: "desc" },
    select: { importedAt: true },
  });
  return day(last?.importedAt);
}

function sourceUrl(id: string): string {
  const s = TERRITOIRES_SOURCES.find((x) => x.id === id);
  if (!s) throw new Error(`Source absente du registre : ${id}`);
  return s.url;
}

export async function runVeilleSourcesTerritoires(): Promise<VeilleReport> {
  const checks = await Promise.all([
    check(
      {
        label: "Répertoire national des élus (maires et conseils)",
        action:
          "`npm run sync:rne:maires`, puis `npx tsx --env-file=.env scripts/sync-conseils.ts --niveau=MUNICIPAL` (et COMMUNAUTAIRE, puis départements et régions sans option)",
      },
      async () => {
        const d = await getJson<DataGouvDataset>(RNE_DATASET_API);
        const dates = d.resources
          .filter((r) => RNE_FILES.test(r.title))
          .map((r) => r.last_modified);
        const held = await db.conseilMembre.aggregate({ _max: { registerDate: true } });
        return { sourceDate: day(dates.sort().at(-1)), heldDate: day(held._max.registerDate) };
      }
    ),
    // One check per scale: each scale is imported as its own batch, so a fresh import of the
    // communes says nothing of the departments.
    ...(
      Object.entries(COMPTES_DATASETS) as [ComptesScale, (typeof COMPTES_DATASETS)[ComptesScale]][]
    ).map(([scale, dataset]) =>
      check(
        {
          label: `Comptes des collectivités (OFGL, ${COMPTES_ECHELLE_LABEL[scale]})`,
          action: `\`npx tsx --env-file=.env scripts/sync-reperes-comptes.ts --echelle=${scale}\` en aperçu, puis \`--write\`, relecture dans /admin/territoires/reperes. Série affichée jusqu'à ${COMPTES_DERNIER_EXERCICE} (src/config/territoire-comptes.ts).`,
        },
        async () => {
          const q = new URLSearchParams({
            where: `jeu_donnees = ${JSON.stringify(dataset.datasetId)}`,
            order_by: "date desc",
            limit: "1",
          });
          const r = await getJson<{ results: { date: string }[] }>(`${OFGL_HISTORY_API}?${q}`);
          return {
            sourceDate: r.results[0]?.date ?? null,
            heldDate: await lastImportOf([sourceUrl(dataset.sourceId)]),
          };
        }
      )
    ),
    check(
      {
        label: "Nitrates de l'eau du robinet (contrôle sanitaire)",
        action:
          "`npx tsx --env-file=.env scripts/sync-reperes-eau.ts` en aperçu, puis `--write`, relecture dans /admin/territoires/reperes",
      },
      async () => {
        const d = await getJson<DataGouvDataset>(EAU_DATASET_API);
        const dates = d.resources.map((r) => r.last_modified).sort();
        return {
          sourceDate: day(dates.at(-1)),
          heldDate: await lastImportOf([sourceUrl("sante-eau-distribuee")]),
        };
      }
    ),
    check(
      {
        label: "Structure par âge (recensement INSEE)",
        action:
          "nouveau millésime : mettre à jour `AGE_FILE` (src/services/sync/reperes-age-plan.ts), puis `npx tsx --env-file=.env scripts/sync-reperes-age.ts` et `--write`",
      },
      async () => {
        const held = await db.territoireRepere.aggregate({
          where: { indicatorKey: { startsWith: "age_tranche_" } },
          _max: { periodEnd: true },
        });
        const heldYear = held._max.periodEnd?.getUTCFullYear() ?? null;
        if (heldYear === null) return { sourceDate: null, heldDate: null };
        const next = heldYear + 1;
        // The edition found is dated by its census year: newer than the year held.
        return {
          sourceDate: (await exists(inseeAgeFileUrl(next), MELODI_ABSENT))
            ? `${next}-12-31`
            : `${heldYear}-12-31`,
          heldDate: `${heldYear}-12-31`,
        };
      }
    ),
    check(
      {
        label: "Intercommunalités au 1er janvier (INSEE)",
        action:
          "`npx tsx --env-file=.env scripts/sync-intercommunalites.ts --dry-run`, puis sans option",
      },
      async () => {
        const held = await db.communeIntercommunalite.aggregate({ _max: { situationDate: true } });
        const heldDay = day(held._max.situationDate);
        if (!heldDay) return { sourceDate: null, heldDate: null };
        const next = Number(heldDay.slice(0, 4)) + 1;
        return {
          sourceDate: (await exists(intercommunalitesFileUrl("epci", next), INSEE_FICHIER_ABSENT))
            ? `${next}-01-01`
            : heldDay,
          heldDate: heldDay,
        };
      }
    ),
  ]);

  const drafts = await db.territoireEvenement.groupBy({
    by: ["type"],
    where: { status: "DRAFT" },
    _count: { _all: true },
    _min: { createdAt: true },
  });
  const draft = (types: string[]) => {
    const rows = drafts.filter((d) => types.includes(d.type));
    const since = rows
      .map((r) => day(r._min.createdAt))
      .filter((d): d is string => !!d)
      .sort();
    return { count: rows.reduce((n, r) => n + r._count._all, 0), since: since[0] ?? null };
  };
  const repereDrafts = await db.repereImport.aggregate({
    where: { status: { in: ["DRAFT", "IN_REVIEW"] } },
    _count: { _all: true },
    _min: { importedAt: true },
  });

  const reviews: VeilleReview[] = [
    {
      label: "Rapports des chambres régionales des comptes en brouillon",
      ...draft(["RAPPORT_CRC"]),
      adminPath: "/admin/territoires/rapports-crc",
    },
    {
      label: "Séances et budgets des portails en brouillon",
      ...draft(["SEANCE_CONSEIL", "BUDGET_ADOPTE"]),
      adminPath: "/admin/territoires/veille",
    },
    {
      label: "Lots de repères à relire",
      count: repereDrafts._count._all,
      since: day(repereDrafts._min.importedAt),
      adminPath: "/admin/territoires/reperes",
    },
  ];

  return classifyVeille(checks, reviews);
}

/** The report as Markdown, for the job summary and the issue. */
export function veilleMarkdown(report: VeilleReport, siteUrl: string): string {
  const lines: string[] = [];
  if (report.newer.length > 0) {
    lines.push("## Sources plus récentes que nos données", "");
    for (const c of report.newer) {
      lines.push(
        `- **${c.label}** : publication du ${c.sourceDate}, nos données du ${c.heldDate ?? "(rien)"}. ${c.action}`
      );
    }
    lines.push("");
  }
  if (report.reviews.length > 0) {
    lines.push("## En attente de relecture", "");
    for (const r of report.reviews) {
      lines.push(
        `- ${r.label} : ${r.count}, le plus ancien du ${r.since ?? "?"}. ${siteUrl}${r.adminPath}`
      );
    }
    lines.push("");
  }
  if (report.upToDate.length > 0) {
    lines.push("## À jour", "");
    for (const c of report.upToDate) lines.push(`- ${c.label} : ${c.heldDate}`);
    lines.push("");
  }
  if (report.unreadable.length > 0) {
    lines.push("## Sources illisibles cette semaine", "");
    for (const c of report.unreadable) lines.push(`- ${c.label} : ${c.error ?? "date absente"}`);
    lines.push("");
  }
  return lines.join("\n");
}
