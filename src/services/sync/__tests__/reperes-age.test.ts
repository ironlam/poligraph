import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  communeFindMany: vi.fn(),
  repereCount: vi.fn(),
  repereCreateMany: vi.fn(),
  sourceFindFirst: vi.fn(),
  sourceCreate: vi.fn(),
  importDeleteMany: vi.fn(),
  importCreate: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    commune: { findMany: h.communeFindMany },
    territoireRepere: { count: h.repereCount, createMany: h.repereCreateMany },
    repereSource: { findFirst: h.sourceFindFirst, create: h.sourceCreate },
    repereImport: { deleteMany: h.importDeleteMany, create: h.importCreate },
  },
}));

import { TERRITOIRES_SOURCES } from "@/config/territoires-sources";
import { licenceOfSource, syncReperesAge } from "@/services/sync/reperes-age";
import {
  AGE_SUM_TOLERANCE,
  parseAgeStructure,
  type AgeRecord,
} from "@/services/sync/reperes-age-plan";

/** The six band sums of one commune, spread on single years as the INSEE table gives them. */
type Bands = [number, number, number, number, number, number];
const RANGES: [number, number][] = [
  [0, 14],
  [15, 29],
  [30, 44],
  [45, 59],
  [60, 74],
  [75, 100],
];
const rec = (
  geo: string,
  age: string,
  value: string,
  extra: Partial<AgeRecord> = {}
): AgeRecord => ({
  GEO: geo,
  GEO_OBJECT: "COM",
  RP_MEASURE: "POP",
  AGE: age,
  SEX: "_T",
  FREQ: "A",
  OBS_STATUS: "A",
  TIME_PERIOD: "2023",
  OBS_VALUE: value,
  ...extra,
});
/** All 102 records of one commune: Y0 to Y99, Y_GE100 and the total. */
function commune(geo: string, bands: Bands, total = bands.reduce((a, b) => a + b, 0)): AgeRecord[] {
  const out: AgeRecord[] = [rec(geo, "_T", String(total))];
  RANGES.forEach(([from, to], k) => {
    const years = to - from + 1;
    for (let y = from; y <= to; y++) {
      out.push(rec(geo, y === 100 ? "Y_GE100" : `Y${y}`, String((bands[k] as number) / years)));
    }
  });
  return out;
}
const KNOWN = new Set(["35238", "15031", "55039", "01001"]);

beforeEach(() => {
  vi.clearAllMocks();
  h.communeFindMany.mockResolvedValue([{ id: "35238" }]);
  h.repereCount.mockResolvedValue(0);
  h.sourceFindFirst.mockResolvedValue(null);
  h.sourceCreate.mockResolvedValue({ id: "src1" });
  h.importDeleteMany.mockResolvedValue({ count: 0 });
  h.importCreate.mockResolvedValue({ id: "imp1" });
  h.repereCreateMany.mockImplementation(async ({ data }: { data: unknown[] }) => ({
    count: data.length,
  }));
});

describe("lecture de la structure par âge", () => {
  it("regroupe les âges détaillés en six tranches dont la somme fait 100 %", () => {
    const r = parseAgeStructure(commune("35238", [100, 200, 200, 200, 150, 150]), KNOWN);
    const rows = r.rows.filter((x) => x.territoryCode === "35238");
    expect(rows.map((x) => x.indicatorKey)).toEqual([
      "age_tranche_0_14",
      "age_tranche_15_29",
      "age_tranche_30_44",
      "age_tranche_45_59",
      "age_tranche_60_74",
      "age_tranche_75_plus",
    ]);
    expect(rows.map((x) => x.value)).toEqual([10, 20, 20, 20, 15, 15]);
    const sum = rows.reduce((a, x) => a + (x.value as number), 0);
    expect(Math.abs(sum - 100)).toBeLessThanOrEqual(AGE_SUM_TOLERANCE);
  });

  it("compte les 100 ans et plus dans la tranche des 75 ans et plus", () => {
    const records = commune("35238", [0, 0, 0, 0, 0, 0], 10).map((x) =>
      x.AGE === "Y_GE100"
        ? { ...x, OBS_VALUE: "1" }
        : x.AGE === "Y20"
          ? { ...x, OBS_VALUE: "9" }
          : x
    );
    const r = parseAgeStructure(records, KNOWN);
    expect(r.rows.find((x) => x.indicatorKey === "age_tranche_75_plus")?.value).toBe(10);
  });

  it("ne garde que les communes, les deux sexes ensemble et le millésime attendu", () => {
    const noise = [
      rec("35238", "Y0", "999", { SEX: "F" }),
      rec("35", "Y0", "999", { GEO_OBJECT: "DEP" }),
      rec("75101", "Y0", "999", { GEO_OBJECT: "ARM" }),
    ];
    const r = parseAgeStructure([...noise, ...commune("35238", [1, 1, 1, 1, 1, 5])], KNOWN);
    expect(r.communes).toBe(1);
    expect(r.rows.find((x) => x.indicatorKey === "age_tranche_75_plus")?.value).toBe(50);
    expect(() =>
      parseAgeStructure([rec("35238", "Y0", "1", { TIME_PERIOD: "2022" })], KNOWN)
    ).toThrow(/Millésime/);
  });

  it("garde la somme à 0,1 près même avec des arrondis ingrats", () => {
    const r = parseAgeStructure(commune("35238", [1, 1, 1, 0, 0, 0]), KNOWN);
    expect(r.sumErrors).toEqual([]);
    const sum = r.rows.reduce((a, x) => a + (x.value ?? 0), 0);
    expect(Math.abs(sum - 100)).toBeLessThanOrEqual(AGE_SUM_TOLERANCE);
  });

  it("n'écrit jamais 0 pour une commune sans effectif : six lignes non établies", () => {
    const absent = commune("15031", [1, 1, 1, 1, 1, 1]).map((x) =>
      x.AGE === "Y40" ? { ...x, OBS_VALUE: "" } : x
    );
    const r = parseAgeStructure([...absent, ...commune("55039", [0, 0, 0, 0, 0, 0])], KNOWN);
    expect(r.rows).toHaveLength(12);
    expect(r.rows.every((x) => x.value === null && x.state === "NON_ETABLI")).toBe(true);
    expect(r.nonEtabli.effectifAbsent).toEqual(["15031"]);
    expect(r.nonEtabli.populationNulle).toEqual(["55039"]);
  });

  it("tient pour absente une commune dont un âge manque au fichier", () => {
    const r = parseAgeStructure(
      commune("15031", [1, 1, 1, 1, 1, 1]).filter((x) => x.AGE !== "Y50"),
      KNOWN
    );
    expect(r.nonEtabli.effectifAbsent).toEqual(["15031"]);
  });

  it("n'écrit pas une commune dont les tranches ne totalisent pas 100 %", () => {
    const r = parseAgeStructure(commune("35238", [100, 200, 200, 200, 150, 100], 1000), KNOWN);
    expect(r.rows).toEqual([]);
    expect(r.sumErrors).toHaveLength(1);
  });

  it("ignore les communes que Poligraph ne connaît pas et les compte", () => {
    const r = parseAgeStructure(commune("99999", [20, 20, 20, 20, 10, 10]), KNOWN);
    expect(r.rows).toEqual([]);
    expect(r.unknownCommunes).toBe(1);
  });

  it("refuse un fichier dont une colonne attendue manque ou un âge inconnu", () => {
    expect(() => parseAgeStructure([{ GEO: "35238", OBS_VALUE: "10" }], KNOWN)).toThrow(
      /Colonne absente/
    );
    expect(() => parseAgeStructure([rec("35238", "Y15T24", "1")], KNOWN)).toThrow(/âge/);
  });
});

describe("écriture du lot", () => {
  const FILE = commune("35238", [100, 200, 200, 200, 150, 150]);

  it("n'écrit rien en aperçu", async () => {
    const r = await syncReperesAge({ dryRun: true, records: FILE });
    expect(r.importId).toBeNull();
    expect(h.importCreate).not.toHaveBeenCalled();
    expect(h.repereCreateMany).not.toHaveBeenCalled();
  });

  it("écrit toujours un brouillon, jamais un lot publié ou en relecture", async () => {
    const r = await syncReperesAge({ dryRun: false, records: FILE });
    expect(h.importCreate.mock.calls[0]?.[0].data.status).toBe("DRAFT");
    expect(r.rowsWritten).toBe(6);
    // Drafts and rejected batches are replaced, never a batch in review or published.
    expect(h.importDeleteMany.mock.calls[0]?.[0].where.status).toEqual({
      in: ["DRAFT", "REJECTED"],
    });
  });

  it("s'arrête si un lot relu ou publié couvre déjà la période", async () => {
    h.repereCount.mockResolvedValueOnce(12);
    await expect(syncReperesAge({ dryRun: false, records: FILE })).rejects.toThrow(/déjà/);
    expect(h.importCreate).not.toHaveBeenCalled();
  });

  it("ne bloque que sur un lot relu ou publié, pas sur un lot rejeté", async () => {
    await syncReperesAge({ dryRun: false, records: FILE });
    const where = h.repereCount.mock.calls[0]?.[0].where;
    expect(where.import.status.in).toEqual(["IN_REVIEW", "PUBLISHED"]);
    expect(JSON.stringify(where)).not.toContain("REJECTED");
  });

  it("le code de l'importeur ne mentionne aucun statut publié", () => {
    for (const f of ["reperes-age.ts", "reperes-age-plan.ts", "reperes-climat.ts"]) {
      const code = readFileSync(join(process.cwd(), "src/services/sync", f), "utf8")
        .split("\n")
        .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
        .join("\n");
      expect(code, f).not.toMatch(/status: "(PUBLISHED|IN_REVIEW)"|revalidateTag/);
    }
  });
});

describe("licence", () => {
  it("lit la licence de la structure par âge au registre", () => {
    expect(licenceOfSource("insee-structure-age").licenceName).toMatch(/Licence Ouverte/);
  });

  it("lit la licence des fiches climatologiques au registre", () => {
    expect(licenceOfSource("meteofrance-normales").licenceName).toMatch(/Licence Ouverte/);
  });

  it("bloque l'import d'une source dont la licence n'est pas établie", () => {
    const source = TERRITOIRES_SOURCES.find((x) => x.id === "meteofrance-normales");
    if (!source) throw new Error("source absente du registre");
    const { name } = source.licence;
    source.licence.name = null;
    try {
      expect(() => licenceOfSource("meteofrance-normales")).toThrow(/import bloqué/);
    } finally {
      source.licence.name = name;
    }
  });
});
