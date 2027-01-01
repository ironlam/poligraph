import Link from "next/link";
import { AN_SEAT_COUNT } from "@/config/labels";
import { KEY_TEXTS_LIMIT } from "@/lib/votes/parliamentary-overview";

export const VOTES_SECTION_ID = "votes-et-participation";

/**
 * How the votes block of a parliamentarian's profile is computed, and what it does not say. The
 * "Méthode" links of that block land here. Figures come from the constants the code uses.
 */
export function VotesMethodology() {
  return (
    <section
      id={VOTES_SECTION_ID}
      aria-labelledby={`${VOTES_SECTION_ID}-title`}
      className="mb-12 scroll-mt-24"
    >
      <h2
        id={`${VOTES_SECTION_ID}-title`}
        className="mb-2 font-display text-2xl font-extrabold tracking-tight"
      >
        Votes et participation des parlementaires
      </h2>
      <p className="mb-6 text-muted-foreground">
        Les votes viennent des données ouvertes de l&apos;Assemblée nationale et du Sénat. Seuls les
        scrutins publics enregistrent un vote nominatif.
      </p>

      <dl className="space-y-4 text-sm text-muted-foreground">
        <div>
          <dt className="font-semibold text-foreground">Votes enregistrés</dt>
          <dd>
            Tous les votes de la personne dans sa chambre depuis le début de son mandat en cours :
            pour, contre, abstention et non-votant. C&apos;est le même nombre sur la fiche et dans
            l&apos;onglet Votes. La page des votes liste aussi les mandats précédents, et le dit.
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-foreground">Participation (Assemblée nationale)</dt>
          <dd>
            Part des scrutins publics tenus depuis le début du mandat où le député a voté pour,
            contre ou s&apos;est abstenu. Le taux n&apos;est publié que si le mandat en cours est
            unique et daté.
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-foreground">Moyenne de l&apos;Assemblée</dt>
          <dd>
            Sur les mêmes scrutins, nombre de pour, contre et abstentions publiés par
            l&apos;Assemblée, rapporté aux {AN_SEAT_COUNT} sièges. Un siège vacant compte comme ne
            votant pas : la moyenne est un peu basse pendant les vacances de siège.
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-foreground">Sénat</dt>
          <dd>
            Le Sénat ne publie pas de donnée qui distingue une absence d&apos;une non-participation
            prévue par son règlement : aucun taux n&apos;est calculé. Les votes restent listés.
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-foreground">Grands textes</dt>
          <dd>
            Le vote sur l&apos;ensemble d&apos;un texte, quand le scrutin est marqué comme important
            (participation, écart du résultat, couverture de presse). Une ligne par texte, sa
            dernière lecture, les {KEY_TEXTS_LIMIT} plus récents sur la fiche. « Comme son groupe »
            compare le vote à la position majoritaire de son groupe actuel sur ce scrutin.
          </dd>
        </div>
      </dl>

      <h3 className="mb-2 mt-6 font-display text-lg font-bold">Ce que ces données ne disent pas</h3>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>
          Un vote à main levée ou par assis et levé ne laisse pas de trace nominative : il
          n&apos;entre dans aucun chiffre.
        </li>
        <li>
          La participation aux scrutins n&apos;est pas une mesure de présence ni de travail : les
          commissions, les amendements déposés et les questions n&apos;y figurent pas.
        </li>
        <li>
          Un scrutin sans position enregistrée n&apos;est pas forcément une absence : la source ne
          distingue pas toujours une absence d&apos;une donnée manquante.
        </li>
        <li>
          Voter autrement que son groupe n&apos;est ni une faute ni un mérite. Aucun classement
          n&apos;est tiré de ces chiffres. Voir aussi les{" "}
          <Link href="/statistiques" className="link-inline">
            statistiques du Parlement
          </Link>
          .
        </li>
      </ul>
    </section>
  );
}
