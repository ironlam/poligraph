// @vitest-environment node
import path from "node:path";
import { asyncBufferFromFile, parquetMetadataAsync } from "hyparquet";
import { describe, expect, it } from "vitest";
import {
  blocsDuScrutin,
  departementCanonique,
  ElectionsAgregeesError,
  lireBureaux,
  type TableAgregee,
} from "@/lib/api/elections-agregees";

// Real extract of the published files (2026-07-07 release): stations 0001 and 0002 of Brest and the
// single station of L'Abergement-Clémenciat (01001), presidential 2022 round 1 and legislative
// 2024 round 1, cut in three row groups: presidential only, mixed, legislative only.
const FIXTURES = path.join(__dirname, "../__fixtures__/elections-agregees");
const fixture = (table: TableAgregee) =>
  asyncBufferFromFile(path.join(FIXTURES, `${table}.parquet`));

async function toutLire<T extends TableAgregee>(table: T, idElection: string) {
  const file = await fixture(table);
  const lots = [];
  for await (const lot of lireBureaux(table, idElection, { file })) lots.push(lot);
  return lots;
}

describe("blocsDuScrutin", () => {
  it("garde les blocs dont le min et le max encadrent le scrutin", async () => {
    const metadata = await parquetMetadataAsync(await fixture("candidats"));
    expect(blocsDuScrutin(metadata, "2024_legi_t1")).toEqual([
      { rowStart: 20, rowEnd: 40 },
      { rowStart: 40, rowEnd: 59 },
    ]);
    expect(blocsDuScrutin(metadata, "2022_pres_t1")).toEqual([
      { rowStart: 0, rowEnd: 20 },
      { rowStart: 20, rowEnd: 40 },
    ]);
    expect(blocsDuScrutin(metadata, "2021_dpmt_t1")).toEqual([]);
  });

  it("garde un bloc sans statistiques plutôt que de risquer de l'écarter", async () => {
    const metadata = await parquetMetadataAsync(await fixture("candidats"));
    for (const groupe of metadata.row_groups) {
      for (const c of groupe.columns) if (c.meta_data) c.meta_data.statistics = undefined;
    }
    expect(blocsDuScrutin(metadata, "2021_dpmt_t1")).toHaveLength(3);
  });
});

describe("lireBureaux", () => {
  it("rend les seules lignes du scrutin demandé, bloc par bloc", async () => {
    const lots = await toutLire("candidats", "2024_legi_t1");
    expect(lots.map((l) => l.length)).toEqual([4, 19]);
    const lignes = lots.flat();
    expect(new Set(lignes.map((l) => l.idElection))).toEqual(new Set(["2024_legi_t1"]));
    expect(lignes.filter((l) => l.codeCommune === "29019")).toHaveLength(16);
    expect(lignes).toContainEqual({
      idElection: "2024_legi_t1",
      codeDepartement: "29",
      codeCommune: "29019",
      codeBureau: "0002",
      noPanneau: 2,
      voix: 205,
      nuance: "ENS",
      nom: "LE GAC",
      prenom: "Didier",
      liste: null,
      libelleAbregeListe: null,
      libelleEtenduListe: null,
      nomTeteListe: null,
      binome: null,
    });
  });

  it("lit la participation par bureau, sans circonscription pour les législatives 2024", async () => {
    const lignes = (await toutLire("general", "2024_legi_t1")).flat();
    expect(lignes).toHaveLength(3);
    const brest1 = lignes.find((l) => l.codeCommune === "29019" && l.codeBureau === "0001");
    expect(brest1).toMatchObject({ inscrits: 910, exprimes: 628, codeCirconscription: null });
    const pres = (await toutLire("general", "2022_pres_t1")).flat();
    expect(pres.find((l) => l.codeCommune === "29019")?.codeCirconscription).toBe("03");
  });

  it("reprend un bloc après une coupure réseau, et abandonne après trois essais", async () => {
    const lire = async (coupures: number) => {
      const vraie = await fixture("candidats");
      let restantes = coupures;
      const file = {
        byteLength: vraie.byteLength,
        slice: (debut: number, fin?: number) => {
          // The footer read runs to the end of the file; only row group reads stop short of it.
          const lectureDeBloc = fin !== undefined && fin < vraie.byteLength;
          if (lectureDeBloc && restantes > 0) {
            restantes--;
            return Promise.reject(new TypeError("fetch failed"));
          }
          return vraie.slice(debut, fin);
        },
      };
      const lignes = [];
      for await (const lot of lireBureaux("candidats", "2024_legi_t1", { file, retryDelayMs: 0 })) {
        lignes.push(...lot);
      }
      return lignes;
    };
    expect(await lire(0)).toHaveLength(23);
    await expect(lire(1)).resolves.toHaveLength(23);
    await expect(lire(10)).rejects.toMatchObject({ kind: "RESEAU" });
  });

  it("ne rend rien pour un scrutin absent du fichier", async () => {
    expect(await toutLire("candidats", "2021_regi_t1")).toEqual([]);
  });

  it("refuse un identifiant de scrutin mal formé", async () => {
    await expect(toutLire("candidats", "2024_legi_t3")).rejects.toMatchObject({
      kind: "REQUETE",
    });
  });

  it("s'arrête avant toute ligne si une colonne attendue manque", async () => {
    const file = await fixture("general");
    const lecture = lireBureaux("candidats", "2024_legi_t1", { file });
    const erreur = await lecture.next().catch((e: unknown) => e);
    expect(erreur).toBeInstanceOf(ElectionsAgregeesError);
    expect(erreur).toMatchObject({ kind: "SCHEMA" });
    expect((erreur as Error).message).toContain("no_panneau");
  });
});

describe("departementCanonique", () => {
  it("ramène les anciennes lettres de l'outre-mer aux codes du premier tour", () => {
    expect(departementCanonique("ZA")).toBe("971");
    expect(departementCanonique("ZD")).toBe("974");
    expect(departementCanonique("ZN")).toBe("988");
  });

  it("laisse les autres codes, Français de l'étranger compris", () => {
    for (const c of ["01", "2A", "971", "ZZ", "ZX"]) expect(departementCanonique(c)).toBe(c);
  });
});
