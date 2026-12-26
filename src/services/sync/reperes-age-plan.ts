/**
 * Pure rules of the age-structure import (#1052, "Le territoire en chiffres", lot R2). No network,
 * no database: the reader of the INSEE records and the checks that decide what may be written.
 *
 * File: INSEE "Population en 2023", base of the detailed tables, table POP1 (population by sex and
 * single year of age, main processing), communal boundaries of 1 January 2026, Mayotte excluded
 * (src/config/territoires-sources.ts). Since the 2023 census INSEE publishes only this long,
 * harmonised format: one record per commune, age and sex. The communal base of the 2022 edition
 * had the six bands' columns; its own 2023 edition has other bands (15-24, 25-39...), so the
 * single-year table is the one that keeps the six bands of the block. Read on 2026-12-26.
 */

export const AGE_FILE = {
  pageUrl: "https://www.insee.fr/fr/statistiques/9006235",
  zipUrl:
    "https://www.insee.fr/fr/statistiques/fichier/9006235/DS_RP_TD_POPULATION_AGESEX_PRINC_2023_CSV_FR.zip",
  zipEntry: "DS_RP_TD_POPULATION_AGESEX_PRINC_2023_data.csv",
  periodStart: "2023-01-01",
  periodEnd: "2023-12-31",
  cogEdition: "2026",
  timePeriod: "2023",
} as const;

/** Single years of age read from the file: Y0 to Y99, then Y_GE100 for 100 and over. */
const LAST_SINGLE_AGE = 99;
const OPEN_AGE = "Y_GE100";
const TOTAL_AGE = "_T";
/** Age records expected for one commune: one per single year, plus the open band. */
export const AGE_RECORDS_PER_COMMUNE = LAST_SINGLE_AGE + 2;

/** The six bands of the block, as inclusive ranges of single years (75 and over is open). */
export const AGE_BANDS: readonly { key: string; from: number; to: number }[] = [
  { key: "age_tranche_0_14", from: 0, to: 14 },
  { key: "age_tranche_15_29", from: 15, to: 29 },
  { key: "age_tranche_30_44", from: 30, to: 44 },
  { key: "age_tranche_45_59", from: 45, to: 59 },
  { key: "age_tranche_60_74", from: 60, to: 74 },
  { key: "age_tranche_75_plus", from: 75, to: Number.POSITIVE_INFINITY },
];

/** Tolerance on the sum of the six shares, in points (kit R2). */
export const AGE_SUM_TOLERANCE = 0.1;

/** One record of the INSEE file, as the CSV parser gives it (header names as keys). */
export type AgeRecord = Record<string, string | undefined>;

export interface AgeRow {
  territoryCode: string;
  indicatorKey: string;
  /** Share of the population, in percent, 2 decimals. Null when not established. */
  value: number | null;
  state: "ETABLI" | "NON_ETABLI";
  reason: "EFFECTIF_ABSENT_SOURCE" | "POPULATION_NULLE" | null;
}

export interface AgeParseReport {
  rows: AgeRow[];
  communes: number;
  /** Communes of the file that Poligraph does not hold. */
  unknownCommunes: number;
  /** Communes with no figure published, or with no inhabitant: six NON_ETABLI rows each. */
  nonEtabli: { effectifAbsent: string[]; populationNulle: string[] };
  /** Communes whose six shares do not total 100 within the tolerance: not written at all. */
  sumErrors: { code: string; sum: number }[];
}

const REQUIRED = ["GEO", "GEO_OBJECT", "AGE", "SEX", "TIME_PERIOD", "OBS_VALUE"] as const;
const round2 = (n: number) => Math.round(n * 100) / 100;

function numberOrNull(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === "") return null;
  const n = Number(raw.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** Index of the band of an AGE code, -1 for the total, null for a code outside the table. */
function bandOf(age: string): number | null {
  if (age === TOTAL_AGE) return -1;
  const years =
    age === OPEN_AGE ? LAST_SINGLE_AGE + 1 : /^Y\d+$/.test(age) ? Number(age.slice(1)) : NaN;
  if (!Number.isInteger(years) || years > LAST_SINGLE_AGE + 1) return null;
  return AGE_BANDS.findIndex((b) => years >= b.from && years <= b.to);
}

interface CommuneCounts {
  total: number | null;
  bands: number[];
  /** Age records read, and those whose value was missing. */
  ages: number;
  missing: boolean;
}

/**
 * Reads the records one at a time and keeps only six sums per commune: the file weighs about
 * 650 MB once unzipped, so it is streamed and never held whole. Only communes (GEO_OBJECT COM),
 * both sexes together (SEX _T) and the expected census year are kept.
 */
export function createAgeReader(knownCommunes: ReadonlySet<string>) {
  const counts = new Map<string, CommuneCounts>();
  const unknown = new Set<string>();
  let checkedHeader = false;

  return {
    add(record: AgeRecord): void {
      if (!checkedHeader) {
        for (const c of REQUIRED) {
          if (!(c in record)) throw new Error(`Colonne absente du fichier INSEE : ${c}`);
        }
        checkedHeader = true;
      }
      if (record.GEO_OBJECT !== "COM" || record.SEX !== "_T") return;
      if (record.TIME_PERIOD !== AGE_FILE.timePeriod) {
        throw new Error(`Millésime inattendu dans le fichier INSEE : ${record.TIME_PERIOD}`);
      }
      const code = (record.GEO ?? "").trim();
      if (!code) return;
      if (!knownCommunes.has(code)) {
        unknown.add(code);
        return;
      }
      const band = bandOf(record.AGE ?? "");
      if (band === null) throw new Error(`Modalité d'âge inattendue : ${record.AGE}`);
      let c = counts.get(code);
      if (!c) {
        c = { total: null, bands: AGE_BANDS.map(() => 0), ages: 0, missing: false };
        counts.set(code, c);
      }
      const value = numberOrNull(record.OBS_VALUE);
      if (band === -1) {
        c.total = value;
        return;
      }
      c.ages++;
      if (value === null) c.missing = true;
      else c.bands[band] = (c.bands[band] as number) + value;
    },

    finish(): AgeParseReport {
      const report: AgeParseReport = {
        rows: [],
        communes: counts.size,
        unknownCommunes: unknown.size,
        nonEtabli: { effectifAbsent: [], populationNulle: [] },
        sumErrors: [],
      };
      for (const [code, c] of counts) {
        const missing = c.missing || c.total === null || c.ages !== AGE_RECORDS_PER_COMMUNE;
        if (missing || c.total === 0) {
          (missing ? report.nonEtabli.effectifAbsent : report.nonEtabli.populationNulle).push(code);
          for (const b of AGE_BANDS) {
            report.rows.push({
              territoryCode: code,
              indicatorKey: b.key,
              value: null,
              state: "NON_ETABLI",
              reason: missing ? "EFFECTIF_ABSENT_SOURCE" : "POPULATION_NULLE",
            });
          }
          continue;
        }
        const shares = c.bands.map((n) => round2((n / (c.total as number)) * 100));
        const sum = shares.reduce((a, s) => a + s, 0);
        if (Math.abs(sum - 100) > AGE_SUM_TOLERANCE) {
          report.sumErrors.push({ code, sum: round2(sum) });
          continue;
        }
        AGE_BANDS.forEach((b, k) =>
          report.rows.push({
            territoryCode: code,
            indicatorKey: b.key,
            value: shares[k] as number,
            state: "ETABLI",
            reason: null,
          })
        );
      }
      return report;
    },
  };
}

/** Whole-array form of the reader, for tests and small extracts. */
export function parseAgeStructure(
  records: Iterable<AgeRecord>,
  knownCommunes: ReadonlySet<string>
): AgeParseReport {
  const reader = createAgeReader(knownCommunes);
  for (const r of records) reader.add(r);
  return reader.finish();
}
