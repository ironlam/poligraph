import Link from "next/link";
import {
  ACTIVITY_CONFIG,
  CANDIDACY_CONFIG,
  MANDATE_WEIGHTS,
  MEDIA_CONFIG,
  PAST_MANDATE_MULTIPLIER,
  RECENCY_CONFIG,
  SCORE_CAPS,
  STATUS_RULES,
} from "@/config/prominence";

export const PROMINENCE_SECTION_ID = "classement-notoriete";

const PAST_SHARE = `${Math.round(PAST_MANDATE_MULTIPLIER * 100)} %`;

/** Every figure comes from config/prominence.ts, so this page cannot drift from the computation. */
const CRITERIA: { label: string; max: number; detail: string }[] = [
  {
    label: "Mandat le plus important",
    max: SCORE_CAPS.mandate,
    detail: `Seul le plus haut mandat ou rôle de parti compte : Président de la République ${MANDATE_WEIGHTS.PRESIDENT_REPUBLIQUE}, Premier ministre ${MANDATE_WEIGHTS.PREMIER_MINISTRE}, ministre ${MANDATE_WEIGHTS.MINISTRE}, député ou sénateur ${MANDATE_WEIGHTS.DEPUTE}, maire ${MANDATE_WEIGHTS.MAIRE}. Un mandat terminé compte pour ${PAST_SHARE} de sa valeur.`,
  },
  {
    label: "Candidature déclarée à la présidentielle 2027",
    max: CANDIDACY_CONFIG.presidentialDeclaredBonus,
    detail:
      "Candidature annoncée par la personne elle-même ou candidature officielle, avec une source publique.",
  },
  {
    label: "Activité",
    max: SCORE_CAPS.activity,
    detail: `Votes au Parlement (jusqu'à ${ACTIVITY_CONFIG.maxVotePoints} points), articles de presse des ${ACTIVITY_CONFIG.pressMonths} derniers mois (jusqu'à ${ACTIVITY_CONFIG.maxPressPoints}) et mentions dans des fact-checks (jusqu'à ${ACTIVITY_CONFIG.maxFactCheckPoints}).`,
  },
  {
    label: "Presse récente",
    max: SCORE_CAPS.media,
    detail: `Articles de presse des ${MEDIA_CONFIG.recentMonths} derniers mois qui citent la personne.`,
  },
  {
    label: "Mandat en cours",
    max: SCORE_CAPS.recency,
    detail: `${RECENCY_CONFIG.currentMandateBonus} points avec un mandat en cours, ${RECENCY_CONFIG.activePartyRoleBonus} avec un rôle actif dans un parti, ${RECENCY_CONFIG.recentlyActiveBonus} pour un mandat terminé depuis moins de 5 ans.`,
  },
];

/**
 * Public explanation of the "Notoriété" sort on /politiques. The tooltip next to the sort links
 * here. Order: what the score is, what it adds up, how press counts, what it leaves out.
 */
export function ProminenceMethodology() {
  return (
    <section
      id={PROMINENCE_SECTION_ID}
      aria-labelledby={`${PROMINENCE_SECTION_ID}-title`}
      className="mb-12 scroll-mt-24"
    >
      <h2
        id={`${PROMINENCE_SECTION_ID}-title`}
        className="mb-2 font-display text-2xl font-extrabold tracking-tight"
      >
        Classement par notoriété
      </h2>
      <p className="mb-6 text-muted-foreground">
        Le tri par défaut de la page{" "}
        <Link href="/politiques" className="link-inline">
          Politiques
        </Link>{" "}
        suit un score sur {SCORE_CAPS.total.toLocaleString("fr-FR")}. Il mesure le poids politique
        et médiatique d&apos;une personne, à partir de données publiques. Ce n&apos;est ni une
        popularité, ni un sondage, ni un jugement.
      </p>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <caption className="sr-only">Critères du score de notoriété et points maximum</caption>
          <thead className="bg-muted/50 text-left">
            <tr>
              <th scope="col" className="p-3 font-semibold">
                Critère
              </th>
              <th scope="col" className="p-3 text-right font-semibold whitespace-nowrap">
                Points max
              </th>
            </tr>
          </thead>
          <tbody>
            {CRITERIA.map((c) => (
              <tr key={c.label} className="border-t align-top">
                <td className="p-3">
                  <span className="font-medium text-foreground">{c.label}</span>
                  <span className="mt-1 block text-muted-foreground">{c.detail}</span>
                </td>
                <td className="p-3 text-right font-semibold tabular-nums">{c.max}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-6 space-y-4 text-sm text-muted-foreground">
        <p>
          <strong className="text-foreground">Le total est plafonné à {SCORE_CAPS.total}.</strong>{" "}
          Les points maximum dépassent ce plafond : plusieurs personnes peuvent donc
          l&apos;atteindre. À score égal, le classement suit l&apos;ordre alphabétique du nom.
        </p>
        <p>
          <strong className="text-foreground">La presse est comptée en échelle progressive.</strong>{" "}
          Les premiers articles rapportent le plus de points, puis chaque article supplémentaire en
          rapporte moins. Le maximum n&apos;est atteint qu&apos;à {MEDIA_CONFIG.saturation} articles
          en {MEDIA_CONFIG.recentMonths} mois, ou{" "}
          {ACTIVITY_CONFIG.pressSaturation.toLocaleString("fr-FR")} en {ACTIVITY_CONFIG.pressMonths}{" "}
          mois. Une personne citée des centaines de fois se distingue ainsi d&apos;une personne
          citée quelques dizaines de fois.
        </p>
        <p>
          <strong className="text-foreground">Ce que le score ne compte pas :</strong> les affaires
          judiciaires, les sondages, les réseaux sociaux et les prises de position. Une affaire ne
          fait ni monter ni descendre une personne dans le classement.
        </p>
        <p>
          <strong className="text-foreground">Mise à jour :</strong> le score est recalculé chaque
          jour. Il sert aussi à décider de publier la fiche d&apos;une personne sans mandat en cours
          : elle est publiée à partir de {STATUS_RULES.publishThreshold} points.
        </p>
      </div>
    </section>
  );
}
