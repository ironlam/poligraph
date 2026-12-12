import type { AffairStatus, Involvement } from "@/generated/prisma";
import { getAttributedCertaintyLevel } from "@/config/certainty";
import { AFFAIR_STATUS_LABELS } from "@/config/labels";

const DESCRIPTION_MAX = 160;

/**
 * Titre et description de référencement d'une fiche d'affaire, issue favorable en tête.
 *
 * Hors du site, il ne reste souvent qu'un nom, un titre et deux lignes de résultat.
 * Pour une personne mise en cause dont la procédure s'est close sans condamnation
 * (relaxe, acquittement, non-lieu, classement sans suite, prescription), le résultat
 * doit dire l'issue avant la qualification : c'est l'« image globale » qui reflète la
 * situation judiciaire actuelle (CJUE, 24 septembre 2019, GC e.a. c/ CNIL, C-136/17,
 * point 78 ; CE, 6 décembre 2019, n° 401258, point 13).
 *
 * Les autres statuts et les rôles sans valeur de charge restent inchangés.
 */
export function outcomeFirstSeo(input: {
  title: string;
  description: string;
  status: AffairStatus;
  involvement: Involvement;
}): { title: string; description: string } {
  const { title, description } = input;
  const level = getAttributedCertaintyLevel({
    status: input.status,
    involvement: input.involvement,
  });
  if (level !== "CLOS_FAVORABLE") {
    return { title, description: description.slice(0, DESCRIPTION_MAX) };
  }

  const label = AFFAIR_STATUS_LABELS[input.status];
  const alreadySaid = title.toLocaleLowerCase("fr").includes(label.toLocaleLowerCase("fr"));
  return {
    title: alreadySaid ? title : `${label} : ${title}`,
    description: `${label}. ${description}`.slice(0, DESCRIPTION_MAX),
  };
}
