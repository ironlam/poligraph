import { cacheLife, cacheTag } from "next/cache";
import type { IntercommunaliteNature } from "@/generated/prisma";
import { INTERCOMMUNALITE_NATURE_LABELS } from "@/config/intercommunalites";
import { db } from "@/lib/db";
import { readConseil, type ConseilBlock, type SourceRef } from "@/lib/data/territoires";

/**
 * Page of one intercommunality (Territoires v2, lot D): its nature, its member communes as the
 * INSEE file lists them at its situation date, and their population. Nothing here reads a person
 * or a party. The Métropole de Lyon is a collectivity with special status, not an
 * intercommunality: no page.
 */

/** Measured on 2026-11-29: 158 member communes at most (a communauté d'agglomération). */
export const MAX_COMMUNES_MEMBRES = 300;

export interface IntercommunaliteMembre {
  inseeCode: string;
  name: string;
  departmentCode: string;
  /** Population municipale of the vintage in force for the commune, null when none. */
  population: number | null;
}

export interface PopulationVintage {
  millesime: number;
  /** ISO date (YYYY-MM-DD) the decree makes the figures apply from. */
  effectiveFrom: string;
  producer: string;
  sourceUrl: string;
}

export interface IntercommunalitePage {
  siren: string;
  name: string;
  nature: IntercommunaliteNature;
  natureLabel: string;
  /** ISO date of the INSEE file's situation ("au 1er janvier"). */
  situationDate: string;
  source: SourceRef;
  /** Alphabetical: the page ranks no commune (D17). */
  membres: IntercommunaliteMembre[];
  /** Department codes of the members, sorted; more than one when the body spans departments. */
  departements: string[];
  /**
   * Sum of the members' populations, only when every member has a figure of one same vintage:
   * a sum across vintages or with a missing commune would be a figure nobody published.
   */
  population: { total: number; vintage: PopulationVintage } | null;
}

interface MembreRow {
  communeId: string;
  commune: { name: string; departmentCode: string };
}

interface PopulationRow {
  communeId: string;
  millesime: number;
  populationMunicipale: number;
  effectiveFrom: Date;
  producer: string;
  sourceUrl: string;
}

/** Pure: the body, its open memberships and their populations in force to the page's shape. */
export function intercommunalitePage(
  body: {
    siren: string;
    name: string;
    nature: IntercommunaliteNature;
    situationDate: Date;
    sourceLabel: string;
    sourceUrl: string;
  },
  rows: readonly MembreRow[],
  populations: readonly PopulationRow[] = [],
  today: Date = new Date()
): IntercommunalitePage | null {
  if (body.nature === "MET69" || rows.length === 0) return null;
  // The vintage in force for each member: the latest one whose effective date has come, as on
  // the commune page (readPopulationEnVigueur). A vintage published ahead is not shown yet.
  const now = today.getTime();
  const byCommune = new Map<string, PopulationRow>();
  for (const p of populations) {
    if (p.effectiveFrom.getTime() > now) continue;
    const held = byCommune.get(p.communeId);
    if (!held || p.effectiveFrom > held.effectiveFrom) byCommune.set(p.communeId, p);
  }
  const membres = rows
    .map((r) => ({
      inseeCode: r.communeId,
      name: r.commune.name,
      departmentCode: r.commune.departmentCode,
      population: byCommune.get(r.communeId)?.populationMunicipale ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr") || a.inseeCode.localeCompare(b.inseeCode));

  const vintages = new Set(rows.map((r) => byCommune.get(r.communeId)?.millesime ?? null));
  const first = byCommune.get(rows[0]!.communeId);
  const population =
    first && vintages.size === 1
      ? {
          total: membres.reduce((n, m) => n + (m.population ?? 0), 0),
          vintage: {
            millesime: first.millesime,
            effectiveFrom: first.effectiveFrom.toISOString().slice(0, 10),
            producer: first.producer,
            sourceUrl: first.sourceUrl,
          },
        }
      : null;

  return {
    siren: body.siren,
    name: body.name,
    nature: body.nature,
    natureLabel: INTERCOMMUNALITE_NATURE_LABELS[body.nature],
    situationDate: body.situationDate.toISOString(),
    source: { label: body.sourceLabel, url: body.sourceUrl },
    membres,
    departements: [...new Set(membres.map((m) => m.departmentCode))].sort(),
    population,
  };
}

export async function getIntercommunalitePage(siren: string): Promise<IntercommunalitePage | null> {
  "use cache";
  cacheTag("territoires", `intercommunalite:${siren}`);
  cacheLife("synced");
  if (!/^[0-9]{9}$/.test(siren)) return null;
  const body = await db.intercommunalite.findUnique({
    where: { siren },
    select: {
      siren: true,
      name: true,
      nature: true,
      situationDate: true,
      sourceLabel: true,
      sourceUrl: true,
    },
  });
  if (!body) return null;
  // Served by the index on siren.
  const rows = await db.communeIntercommunalite.findMany({
    where: { siren, validTo: null },
    select: { communeId: true, commune: { select: { name: true, departmentCode: true } } },
    orderBy: { communeId: "asc" },
    take: MAX_COMMUNES_MEMBRES,
  });
  if (rows.length === 0) return null;
  // The vintages in force for the members (a few each): the pure function keeps the latest.
  const populations = await db.communePopulation.findMany({
    where: { communeId: { in: rows.map((r) => r.communeId) }, effectiveFrom: { lte: new Date() } },
    select: {
      communeId: true,
      millesime: true,
      populationMunicipale: true,
      effectiveFrom: true,
      producer: true,
      sourceUrl: true,
    },
  });
  return intercommunalitePage(body, rows, populations);
}

/**
 * Conseil communautaire as the national register of elected officials lists it (lot D, D22: no
 * link to a profile). Not established for the EPT, which the register file does not cover.
 */
export async function getConseilCommunautaire(siren: string): Promise<ConseilBlock> {
  "use cache";
  cacheTag("territoires", `intercommunalite:${siren}`);
  cacheLife("synced");
  return readConseil("COMMUNAUTAIRE", siren);
}
