import {
  BLOCS_AXE,
  NUANCE_SEUIL_POPULATION,
  nuanceListe2026,
  type BlocClivage,
} from "@/config/nuances-municipales-2026";
import type { MaireListe2026 } from "@/lib/data/territoires";

export interface ListeMaireVue {
  listName: string;
  enTete: boolean;
  nuance: { code: string; libelle: string; bloc: BlocClivage; surAxe: boolean } | null;
  /** True when no nuance is shown in a commune under the ministry's threshold. */
  sousSeuil: boolean;
}

/**
 * What the mayor block shows of the mayor's 2026 list. Pure. A code outside the 2026 grid shows no
 * nuance (never a guess). The threshold rule is stated only when the population is known and under
 * 3,500; it is said as a rule, not as a confirmed absence for this list.
 */
export function listeMaireVue(
  liste: MaireListe2026 | null,
  population: number | null
): ListeMaireVue | null {
  if (!liste) return null;
  const grille = nuanceListe2026(liste.nuanceCode);
  const nuance =
    grille && liste.nuanceCode
      ? {
          code: liste.nuanceCode,
          libelle: grille.libelle,
          bloc: grille.bloc,
          surAxe: (BLOCS_AXE as readonly BlocClivage[]).includes(grille.bloc),
        }
      : null;
  return {
    listName: liste.listName,
    enTete: liste.enTete,
    nuance,
    sousSeuil: !nuance && population != null && population < NUANCE_SEUIL_POPULATION,
  };
}
