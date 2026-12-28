import {
  BLOCS_AXE,
  NUANCE_SEUIL_POPULATION,
  nuanceListe2026,
  type BlocClivage,
} from "@/config/nuances-municipales-2026";
import type { MaireRattachement } from "@/lib/data/territoires";

export interface RattachementVue {
  parti: MaireRattachement["parti"];
  liste: {
    listName: string;
    enTete: boolean;
    nuance: { code: string; libelle: string; bloc: BlocClivage; surAxe: boolean } | null;
    /** True when no nuance is shown because the commune is under the ministry's threshold. */
    sousSeuil: boolean;
  } | null;
}

/**
 * What the mayor block shows of the attachment. Pure. A code outside the 2026 grid shows no
 * nuance (never a guess); the threshold sentence is said only when the population is known and
 * under 3,500, since a chef-lieu d'arrondissement below it can carry a nuance.
 */
export function rattachementVue(
  r: MaireRattachement | null,
  population: number | null
): RattachementVue | null {
  if (!r || (!r.parti && !r.liste2026)) return null;
  if (!r.liste2026) return { parti: r.parti, liste: null };

  const grille = nuanceListe2026(r.liste2026.nuanceCode);
  const nuance =
    grille && r.liste2026.nuanceCode
      ? {
          code: r.liste2026.nuanceCode,
          libelle: grille.libelle,
          bloc: grille.bloc,
          surAxe: (BLOCS_AXE as readonly BlocClivage[]).includes(grille.bloc),
        }
      : null;
  return {
    parti: r.parti,
    liste: {
      listName: r.liste2026.listName,
      enTete: r.liste2026.enTete,
      nuance,
      sousSeuil: !nuance && population != null && population < NUANCE_SEUIL_POPULATION,
    },
  };
}
