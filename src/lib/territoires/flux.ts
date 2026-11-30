import { getDepartmentBySlug } from "@/config/departments";
import { REGIONS } from "@/config/regions";
import type { FilEvenement } from "@/lib/data/territoire-fil";
import type { RssItem } from "@/lib/rss";
import { phraseEvenement } from "@/lib/territoires/evenements";
import {
  territoireDepartementPath,
  territoireFluxPath,
  territoireRegionPath,
} from "@/lib/territoires/paths";

/**
 * RSS feed of one department or one region (Territoires v2, lot E). Pure. The feed carries the
 * published events attached to that territory, the same rows as its « Dernières nouvelles »
 * block. Events of the communes it contains are not in it, and no judicial affair ever is
 * (D18, D24): `TerritoireEvenement` holds none.
 */

export interface FluxTerritoire {
  type: "DEP" | "REG";
  code: string;
  /** Name of the feed: "Finistère (29)", "Bretagne". */
  nom: string;
  /** Path of the territory page. */
  page: string;
  /** Path of the feed itself. */
  flux: string;
}

/** The territory behind a feed address, or null when the address names none. */
export function resolveFluxTerritoire(echelon: string, slug: string): FluxTerritoire | null {
  if (echelon === "departements") {
    const dept = getDepartmentBySlug(slug);
    if (!dept) return null;
    return {
      type: "DEP",
      code: dept.code,
      nom: `${dept.name} (${dept.code})`,
      page: territoireDepartementPath(slug),
      flux: territoireFluxPath("departements", slug),
    };
  }
  if (echelon === "regions") {
    const region = REGIONS.find((r) => r.slug === slug);
    if (!region) return null;
    return {
      type: "REG",
      code: region.code,
      nom: region.name,
      page: territoireRegionPath(slug),
      flux: territoireFluxPath("regions", slug),
    };
  }
  return null;
}

/** One entry: the date of the fact, the templated sentence, and the link to the source itself. */
export function fluxItem(e: FilEvenement): RssItem {
  const source = `Source : ${e.source.label}.`;
  return {
    title: phraseEvenement(e.evenement),
    link: e.source.url,
    description:
      e.evenement.type === "RAPPORT_CRC"
        ? `${e.evenement.titre.replace(/[.\s]+$/, "")}. ${source}`
        : source,
    pubDate: new Date(`${e.date}T00:00:00Z`),
    // Two events can share a source page (both rounds of one election): the id tells them apart.
    guid: `poligraph:territoire-evenement:${e.id}`,
    guidIsPermaLink: false,
  };
}
