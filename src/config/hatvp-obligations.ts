import { MandateType } from "@/generated/prisma";

/**
 * What a mandate obliges its holder to declare to the HATVP, and what a citizen can open.
 *
 * Sources, read on 2026-12-07:
 * - code électoral, art. LO 135-1 and LO 135-2 (deputies, and senators by reference): the
 *   declaration of interests and activities is published online, the asset declaration is open
 *   to consultation in the prefecture only;
 * - loi n° 2013-907 du 11 octobre 2013, art. 4, 5, 11 and 12: members of the Government (both
 *   published online), MEPs (same regime as parliamentarians), local executives (declaration of
 *   interests published online, asset declaration not public).
 *
 * A mandate absent from this table carries no obligation that this site can state from the
 * mandate alone. Add a row only with its legal source.
 */

/** Where the asset declaration of a mandate can be read. */
export type AssetDeclarationAccess = "ONLINE" | "PREFECTURE" | "NOT_PUBLIC";

export type HatvpObligation = {
  /** The mandate as the reader sees it in the sentence: « en tant que … ». */
  label: string;
  assets: AssetDeclarationAccess;
  /**
   * Set when the obligation depends on a threshold this site does not hold per mandate (size of
   * the commune, budget of the intercommunality). Shown as is, never resolved by a guess.
   */
  condition?: string;
};

const PARLIAMENT: Pick<HatvpObligation, "assets"> = { assets: "PREFECTURE" };
const GOVERNMENT: Pick<HatvpObligation, "assets"> = { assets: "ONLINE" };
const LOCAL: Pick<HatvpObligation, "assets"> = { assets: "NOT_PUBLIC" };

export const HATVP_OBLIGATIONS: Partial<Record<MandateType, HatvpObligation>> = {
  [MandateType.DEPUTE]: { label: "membre de l'Assemblée nationale", ...PARLIAMENT },
  [MandateType.SENATEUR]: { label: "membre du Sénat", ...PARLIAMENT },
  [MandateType.DEPUTE_EUROPEEN]: { label: "membre du Parlement européen", ...PARLIAMENT },
  [MandateType.PREMIER_MINISTRE]: { label: "membre du Gouvernement", ...GOVERNMENT },
  [MandateType.MINISTRE]: { label: "membre du Gouvernement", ...GOVERNMENT },
  [MandateType.MINISTRE_DELEGUE]: { label: "membre du Gouvernement", ...GOVERNMENT },
  [MandateType.SECRETAIRE_ETAT]: { label: "membre du Gouvernement", ...GOVERNMENT },
  [MandateType.PRESIDENT_REGION]: { label: "à la tête d'un conseil régional", ...LOCAL },
  [MandateType.PRESIDENT_DEPARTEMENT]: {
    label: "à la tête d'un conseil départemental",
    ...LOCAL,
  },
  [MandateType.MAIRE]: {
    label: "maire",
    ...LOCAL,
    condition: "si la commune compte plus de 20 000 habitants",
  },
  [MandateType.PRESIDENT_INTERCOMMUNALITE]: {
    label: "à la tête d'une intercommunalité",
    ...LOCAL,
    condition:
      "si l'intercommunalité compte plus de 20 000 habitants ou dépasse 5 millions d'euros de recettes de fonctionnement",
  },
};

export const ASSET_ACCESS_LABELS: Record<AssetDeclarationAccess, string> = {
  ONLINE: "déclaration de patrimoine publiée en ligne",
  PREFECTURE: "déclaration de patrimoine consultable en préfecture, non publiée en ligne",
  NOT_PUBLIC: "déclaration de patrimoine non rendue publique",
};
