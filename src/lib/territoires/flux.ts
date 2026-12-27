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
 * block. Of the communes it contains, a department carries one thing: the public meetings of the
 * candidates (D30), from their publication. No judicial affair ever is in a feed (D18, D24):
 * `TerritoireEvenement` holds none.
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

const DATE_LONGUE = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" });

/** "1er février 2027" */
const dateLongue = (iso: string) =>
  DATE_LONGUE.format(new Date(`${iso}T00:00:00Z`)).replace(/^1 /, "1er ");

/**
 * One entry: the date of the fact, the templated sentence, and the link to the source itself. A
 * meeting is dated from its entry on the site, so its own day opens the title.
 */
export function fluxItem(e: FilEvenement): RssItem {
  const source = `Source : ${e.source.label}.`;
  return {
    title: e.saisiLe
      ? `${dateLongue(e.date)}, ${phraseEvenement(e.evenement)}`
      : phraseEvenement(e.evenement),
    link: e.source.url,
    description:
      e.evenement.type === "RAPPORT_CRC"
        ? `${e.evenement.titre.replace(/[.\s]+$/, "")}. ${source}`
        : source,
    pubDate: new Date(e.saisiLe ?? `${e.date}T00:00:00Z`),
    // Two events can share a source page (both rounds of one election): the id tells them apart.
    guid: `poligraph:territoire-evenement:${e.id}`,
    guidIsPermaLink: false,
  };
}
