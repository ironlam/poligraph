import { Metadata } from "next";
import Link from "next/link";
import {
  CERTAINTY_LABELS,
  CERTAINTY_COLORS,
  CERTAINTY_DESCRIPTIONS,
  type CertaintyLevel,
} from "@/config/certainty";
import { AFFAIR_SUPER_CATEGORY_LABELS, type AffairSuperCategory } from "@/config/labels";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { HISTORICAL_GROUP_POSITIONS_PUBLIC } from "@/config/historical-positions";
import {
  HISTORICAL_POSITIONS_SECTION_ID,
  HistoricalPositionsMethodology,
} from "./HistoricalPositionsMethodology";
import { PROMINENCE_SECTION_ID, ProminenceMethodology } from "./ProminenceMethodology";
import { VOTES_SECTION_ID, VotesMethodology } from "./VotesMethodology";

export const metadata: Metadata = {
  title: "Méthodologie de Poligraph",
  description:
    "Découvrez comment Poligraph sélectionne, source, vérifie et présente ses données politiques.",
  alternates: { canonical: "/methodologie" },
};

const CERTAINTY_ORDER: CertaintyLevel[] = [
  "ETABLI",
  "PRONONCE",
  "EN_COURS",
  "CLOS_SANS_CHARGE",
  "CLOS_FAVORABLE",
];

const CERTAINTY_STATUSES: Record<CertaintyLevel, string[]> = {
  ETABLI: ["Condamnation définitive"],
  PRONONCE: ["Condamnation en première instance", "Appel en cours"],
  EN_COURS: [
    "Plainte déposée",
    "Signalement au parquet",
    "Enquête préliminaire",
    "Instruction",
    "Mise en examen",
    "Renvoi devant le tribunal",
    "Procès en cours",
  ],
  CLOS_SANS_CHARGE: ["Instruction clôturée, sans mise en examen"],
  CLOS_FAVORABLE: [
    "Relaxe",
    "Acquittement",
    "Non-lieu",
    "Action publique éteinte par prescription",
    "Classement sans suite",
  ],
};

const SUPER_CATEGORIES: { key: AffairSuperCategory; description: string }[] = [
  {
    key: "PROBITE",
    description:
      "Infractions liées à l'exercice d'un mandat ou d'une fonction publique : corruption, trafic d'influence, prise illégale d'intérêts, favoritisme, détournement de fonds publics, emplois fictifs, conflits d'intérêts. Ces infractions sont spécifiques aux responsables publics (inspiré de la classification Sapin II).",
  },
  {
    key: "FINANCES",
    description:
      "Infractions financières : fraude fiscale, abus de biens sociaux, blanchiment, escroquerie, ainsi que le financement illégal de campagne ou de parti.",
  },
  {
    key: "PERSONNES",
    description:
      "Atteintes aux personnes : violences, harcèlement moral ou sexuel, agressions sexuelles, menaces.",
  },
  {
    key: "EXPRESSION",
    description:
      "Infractions liées à l'expression publique : diffamation, injure, provocation à la haine, apologie du terrorisme.",
  },
  {
    key: "AUTRE",
    description: "Infractions ne relevant pas des catégories précédentes.",
  },
];

export default function MethodologiePage() {
  return (
    <main className="container mx-auto max-w-3xl px-4 pt-4 pb-12">
      <Breadcrumb items={[{ label: "Sources", href: "/sources" }, { label: "Méthodologie" }]} />
      <h1 className="text-3xl font-display font-extrabold tracking-tight mb-2">Méthodologie</h1>
      <p className="text-muted-foreground mb-6">
        Comment Poligraph sélectionne, vérifie et présente les informations publiées sur le site.
      </p>

      <nav aria-label="Méthodes par domaine" className="mb-12 grid gap-3 sm:grid-cols-2">
        <Link
          href="/methodologie/soutien-projets-gouvernementaux"
          className="rounded-xl border border-border p-4 hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <span className="block font-bold">Projets gouvernementaux</span>
          <span className="mt-1 block text-sm text-muted-foreground">
            Périmètre et calcul des parts de pour, d{"'"}abstention et de contre.
          </span>
        </Link>
        <Link
          href="/methodologie/mesures-presidentielle-2027"
          className="rounded-xl border border-border p-4 hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <span className="block font-bold">Mesures de la présidentielle 2027</span>
          <span className="mt-1 block text-sm text-muted-foreground">
            Sélection, sources, relecture, classement et comparaison.
          </span>
        </Link>
        <Link
          href="#affaires-judiciaires"
          className="rounded-xl border border-border p-4 hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <span className="block font-bold">Affaires judiciaires</span>
          <span className="mt-1 block text-sm text-muted-foreground">
            Niveaux de certitude, catégories et règles de comptage.
          </span>
        </Link>
        <Link
          href="/methodologie/sources-medias"
          className="rounded-xl border border-border p-4 hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <span className="block font-bold">Médias admis comme sources</span>
          <span className="mt-1 block text-sm text-muted-foreground">
            Critères, refus, demandes d{"'"}ajout et liste complète.
          </span>
        </Link>
        <Link
          href="/methodologie/decisions-territoires"
          className="rounded-xl border border-border p-4 hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <span className="block font-bold">Décisions des conseils</span>
          <span className="mt-1 block text-sm text-muted-foreground">
            Protocole du pilote : communes, actes retenus, sources et relecture.
          </span>
        </Link>
        <Link
          href="#candidatures-presidentielle-2027"
          className="rounded-xl border border-border p-4 hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <span className="block font-bold">Candidatures à la présidentielle 2027</span>
          <span className="mt-1 block text-sm text-muted-foreground">
            Statuts de déclaration, sources et distinction avec la candidature officielle.
          </span>
        </Link>
        <Link
          href={`#${PROMINENCE_SECTION_ID}`}
          className="rounded-xl border border-border p-4 hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <span className="block font-bold">Classement par notoriété</span>
          <span className="mt-1 block text-sm text-muted-foreground">
            Les critères du score qui ordonne la liste des politiques, et ce qu{"'"}il ne compte
            pas.
          </span>
        </Link>
        <Link
          href={`#${VOTES_SECTION_ID}`}
          className="rounded-xl border border-border p-4 hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <span className="block font-bold">Votes et participation</span>
          <span className="mt-1 block text-sm text-muted-foreground">
            Votes enregistrés, participation, moyenne de l{"'"}Assemblée et grands textes.
          </span>
        </Link>
        {HISTORICAL_GROUP_POSITIONS_PUBLIC && (
          <Link
            href={`#${HISTORICAL_POSITIONS_SECTION_ID}`}
            className="rounded-xl border border-border p-4 hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span className="block font-bold">Votes des groupes à la date du scrutin</span>
            <span className="mt-1 block text-sm text-muted-foreground">
              Ce que l{"'"}addition par groupe montre, ses limites et ses sources.
            </span>
          </Link>
        )}
      </nav>

      {HISTORICAL_GROUP_POSITIONS_PUBLIC && <HistoricalPositionsMethodology />}

      <VotesMethodology />

      <ProminenceMethodology />

      <section
        id="candidatures-presidentielle-2027"
        aria-labelledby="candidatures-presidentielle-title"
        className="mb-12"
      >
        <h2
          id="candidatures-presidentielle-title"
          className="mb-2 font-display text-2xl font-extrabold tracking-tight"
        >
          Candidatures à la présidentielle 2027
        </h2>
        <p className="mb-6 text-muted-foreground">
          Les statuts affichés dans le hub décrivent le niveau de déclaration politique établi par
          des sources vérifiables. Ils ne constituent pas la liste officielle des candidats au
          scrutin.
        </p>
        <div className="space-y-3 text-sm text-muted-foreground">
          {[
            [
              "Candidature officielle",
              "La personne figure dans la liste officielle établie après le contrôle institutionnel prévu pour l'élection présidentielle.",
            ],
            ["Candidature annoncée", "La personne a annoncé elle-même sa candidature."],
            [
              "Personnalité pressentie",
              "Des sources crédibles rapportent une intention, sans annonce publique établie par la personne.",
            ],
            [
              "Personnalité évoquée",
              "La personne est citée comme une possibilité, sans intention suffisamment établie.",
            ],
            ["Candidature retirée", "La candidature avait été annoncée, puis retirée ou écartée."],
          ].map(([label, description]) => (
            <div key={label} className="rounded-lg border p-4">
              <h3 className="font-medium text-foreground mb-1">{label}</h3>
              <p>{description}</p>
            </div>
          ))}
        </div>
        <p className="mt-6 text-sm text-muted-foreground">
          Pour la présidentielle, la qualification officielle intervient dans la procédure
          électorale après le dépôt des candidatures et la vérification des présentations par le
          Conseil constitutionnel. Poligraph conserve donc deux notions séparées : la candidature
          annoncée, qui relève d&apos;une déclaration politique sourcée, et la candidature
          officielle, qui relève de la procédure électorale. Pour les règles de l’élection,
          consultez la page du{" "}
          <Link
            href="https://www.elections.interieur.gouv.fr/scrutins/lelection-presidentielle/election-presidentielle-je-suis-candidat"
            className="link-inline"
            target="_blank"
            rel="noopener noreferrer"
          >
            ministère de l’Intérieur
          </Link>{" "}
          et le dossier pédagogique de{" "}
          <Link
            href="https://www.vie-publique.fr/questions-reponses/269379-election-presidentielle-2027-lessentiel-en-questions-reponses"
            className="link-inline"
            target="_blank"
            rel="noopener noreferrer"
          >
            Vie publique
          </Link>
          .
        </p>
        <h3
          id="publications-candidats-title"
          className="mt-8 mb-2 font-display text-lg font-bold text-foreground"
        >
          Publications des candidats sur Bluesky
        </h3>
        <p className="text-sm text-muted-foreground">
          La fiche d&apos;un candidat montre ses dernières publications sur Bluesky seulement si son
          site officiel de campagne renvoie lui-même vers ce compte. Aucun compte n&apos;est retenu
          par une recherche, par la ressemblance d&apos;un nom ou depuis un autre réseau. Ces
          publications sont les mots du candidat : Poligraph ne les vérifie pas et ne s&apos;en sert
          jamais comme source. Chaque fiche en montre le même nombre, les plus récentes, dans
          l&apos;ordre du réseau, sans partages ni réponses.
        </p>
      </section>

      <section
        id="interets-declares"
        aria-labelledby="interets-declares-title"
        className="mb-12 scroll-mt-24"
      >
        <h2
          id="interets-declares-title"
          className="mb-2 font-display text-2xl font-extrabold tracking-tight"
        >
          Intérêts déclarés
        </h2>
        <p className="mb-4 text-muted-foreground">
          Trois sources publiques, chacune affichée avec sa date et son lien : les déclarations
          d&apos;intérêts publiées par la{" "}
          <a
            href="https://www.hatvp.fr/"
            className="link-inline"
            target="_blank"
            rel="noopener noreferrer"
          >
            HATVP
          </a>
          , les registres des déports de l&apos;Assemblée nationale et du Sénat, et les exposés
          sommaires des amendements.
        </p>
        <ul className="mb-4 list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          <li>
            <strong className="text-foreground">Déports.</strong> Un parlementaire peut déclarer
            qu&apos;il ne prend pas part à un vote ou à des travaux parce qu&apos;il estime être en
            situation de conflit d&apos;intérêts. Poligraph reprend la date, le texte visé et la
            portée. Le motif n&apos;est jamais repris : il nomme souvent un proche. Une ligne du
            registre n&apos;est rattachée à une fiche que si un seul parlementaire de la chambre, en
            fonction ce jour-là, porte ce nom.
          </li>
          <li>
            <strong className="text-foreground">Organisations citées.</strong> Certains auteurs
            écrivent dans l&apos;exposé sommaire qu&apos;un amendement a été travaillé avec une
            organisation ou proposé par elle. Citer une organisation est une bonne pratique de
            transparence. Un nom n&apos;est affiché qu&apos;après relecture humaine, qui le rattache
            à une organisation identifiée (SIREN ou répertoire de la HATVP) ; seul l&apos;auteur de
            l&apos;amendement est concerné, pas les cosignataires.
          </li>
          <li>
            <strong className="text-foreground">
              Organisations qui déclarent agir sur un texte.
            </strong>{" "}
            Le répertoire des représentants d&apos;intérêts de la HATVP (Licence Ouverte) liste les
            actions que les organisations déclarent. Une action n&apos;est rattachée à un dossier
            que si elle le désigne sans ambiguïté (projet de loi de finances ou de financement de la
            sécurité sociale d&apos;une année, numéro du texte à l&apos;Assemblée). Ces
            organisations ne sont jamais reliées à un élu. Quand une personne inscrite en son nom
            propre a demandé que son identité ne soit pas diffusée (répertoire Sirene), la liste
            affiche sa catégorie et la mention « nom non diffusé », en fin de liste.
          </li>
        </ul>
        <h3 className="mb-2 font-display text-lg font-bold text-foreground">
          Ce que ces données ne disent pas
        </h3>
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          <li>
            Elles ne mesurent aucune influence. Aucun score, aucun classement : un intérêt déclaré,
            un déport ou une organisation citée n&apos;est jamais mis en regard d&apos;un vote.
          </li>
          <li>
            Un déport est une démarche volontaire de prévention. Son absence ne signifie pas
            l&apos;absence de conflit, ni sa présence l&apos;existence d&apos;une faute.
          </li>
          <li>
            Le répertoire de la HATVP ne dit pas quels élus ont été rencontrés. Un auteur qui ne
            cite aucune organisation peut en avoir consulté.
          </li>
          <li>
            Les données peuvent être incomplètes ou en retard sur les sources. Une erreur se signale
            depuis chaque page.
          </li>
        </ul>
      </section>

      <section id="affaires-judiciaires" aria-labelledby="affaires-judiciaires-title">
        <h2
          id="affaires-judiciaires-title"
          className="mb-2 font-display text-2xl font-extrabold tracking-tight"
        >
          Affaires judiciaires
        </h2>
        <p className="mb-10 text-muted-foreground">
          Comment Poligraph classe, présente et comptabilise les procédures judiciaires.
        </p>

        {/* Section 1: Certainty levels */}
        <section className="mb-12">
          <h3 className="text-xl font-display font-semibold mb-4">
            Niveaux de certitude judiciaire
          </h3>
          <p className="text-muted-foreground mb-6">
            Chaque affaire est classée selon l{"'"}avancement de la procédure judiciaire. Ce
            classement reflète le degré de certitude juridique, pas la gravité de l{"'"}infraction.
          </p>
          <div className="space-y-4">
            {CERTAINTY_ORDER.map((level) => (
              <div key={level} className="rounded-lg border p-4">
                <div className="flex items-center gap-3 mb-2">
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${CERTAINTY_COLORS[level]}`}
                  >
                    {CERTAINTY_LABELS[level]}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground mb-2">
                  {CERTAINTY_DESCRIPTIONS[level]}
                </p>
                <ul className="text-sm text-muted-foreground list-disc list-inside">
                  {CERTAINTY_STATUSES[level].map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* Section 2: Super-categories */}
        <section className="mb-12">
          <h3 className="text-xl font-display font-semibold mb-4">Types d{"'"}infractions</h3>
          <p className="text-muted-foreground mb-6">
            Les affaires sont regroupées en cinq grandes catégories, inspirées du cadre de la{" "}
            <Link
              href="https://www.legifrance.gouv.fr/loda/id/JORFTEXT000033558528"
              className="link-inline"
              target="_blank"
              rel="noopener noreferrer"
            >
              loi Sapin II
            </Link>{" "}
            pour la distinction entre infractions liées à la probité et infractions de droit commun.
          </p>
          <div className="space-y-3">
            {SUPER_CATEGORIES.map(({ key, description }) => (
              <div key={key} className="rounded-lg border p-4">
                <h4 className="font-medium mb-1">{AFFAIR_SUPER_CATEGORY_LABELS[key]}</h4>
                <p className="text-sm text-muted-foreground">{description}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="dossiers-communs" className="mb-12 scroll-mt-24">
          <h3 className="text-xl font-display font-semibold mb-4">Dossiers communs</h3>
          <div className="space-y-3 text-muted-foreground">
            <p>
              Quand une même procédure vise plusieurs personnes, chacune garde sa propre fiche. Nous
              rattachons ces fiches à un dossier commun lorsqu{"'"}une source établit qu{"'"}elles
              relèvent de la même procédure : même instruction, même renvoi ou même procès.
            </p>
            <p>
              Une fiche issue d{"'"}une procédure distincte n{"'"}entre pas dans le dossier, même
              quand l{"'"}histoire est liée. La fiche d{"'"}une personne seulement citée ou entendue
              comme témoin non plus. Une fiche rattachée par erreur est retirée du dossier.
            </p>
            <p>
              La page d{"'"}un dossier ne montre que des fiches publiées. Elle donne pour chaque
              personne la situation établie par sa propre fiche, et son résumé décrit la procédure
              sans rien dire de l{"'"}issue pour une personne nommée.
            </p>
          </div>
        </section>

        <section id="conservation-et-droits" className="mb-12 scroll-mt-24">
          <h3 className="text-xl font-display font-semibold mb-4">
            Mise à jour, conservation et droits des personnes
          </h3>
          <div className="space-y-3 text-muted-foreground">
            <p>
              Une fiche suit la procédure : chaque nouvelle étape sourcée met à jour son statut.
              Quand la procédure se termine sans condamnation, cette issue s{"'"}affiche en premier,
              sur la fiche comme dans le titre lu par les moteurs de recherche.
            </p>
            <p>
              Nous réexaminons régulièrement les fiches anciennes : issues favorables, condamnations
              définitives anciennes, procédures sans nouvelle depuis longtemps, personnes qui n{"'"}
              exercent plus de fonction publique. Une fiche qui n{"'"}a plus d{"'"}intérêt pour l
              {"'"}information du public est retirée.
            </p>
            <p>
              Toute personne citée peut demander la rectification d{"'"}une information, le réexamen
              d{"'"}un rattachement, s{"'"}opposer à la publication ou exercer son droit de réponse,
              en écrivant à{" "}
              <a href="mailto:contact@poligraph.fr" className="link-inline">
                contact@poligraph.fr
              </a>
              . En cas de doute sérieux, la fiche est retirée le temps de la vérification. Le détail
              figure dans la{" "}
              <Link href="/confidentialite#personnes-citees" className="link-inline">
                politique de confidentialité
              </Link>
              .
            </p>
          </div>
        </section>

        {/* Section 3: Counting rules / Maturity model */}
        <section id="comment-nous-comptons" className="mb-12">
          <h3 className="text-xl font-display font-semibold mb-4">Comment nous comptons</h3>
          <p className="text-muted-foreground mb-6">
            Les compteurs agrégés (page d{"'"}accueil, pages de partis, badges sur les profils)
            utilisent un seuil de maturité judiciaire pour ne mettre en avant que les affaires
            validées par un juge.
          </p>
          <div className="space-y-3 text-sm text-muted-foreground">
            <div className="rounded-lg border border-red-200 dark:border-red-800 p-4">
              <h4 className="font-medium text-foreground mb-1">
                Condamnations définitives (comptabilisées)
              </h4>
              <p>
                Décision devenue définitive : les voies de recours sont épuisées. Seul ce compteur
                est présenté comme &laquo;&nbsp;condamnation définitive&nbsp;&raquo; sur le site.
              </p>
            </div>
            <div className="rounded-lg border border-red-200 dark:border-red-800 p-4">
              <h4 className="font-medium text-foreground mb-1">
                Condamnations non définitives (comptabilisées à part)
              </h4>
              <p>
                Condamnation en première instance, en appel ou pendant un pourvoi en cassation. Elle
                n{"'"}est jamais présentée comme définitive : la présomption d{"'"}innocence s{"'"}
                applique jusqu{"'"}à la décision définitive.
              </p>
            </div>
            <div className="rounded-lg border border-amber-200 dark:border-amber-800 p-4">
              <h4 className="font-medium text-foreground mb-1">
                Procédures validées par un juge (comptabilisées)
              </h4>
              <p>
                Mise en examen, instruction, renvoi devant le tribunal, procès en cours. Un juge a
                estimé qu{"'"}il existait des indices graves ou concordants justifiant des
                poursuites.
              </p>
            </div>
            <div className="rounded-lg border p-4">
              <h4 className="font-medium text-foreground mb-1">
                Enquêtes préliminaires (non comptabilisées)
              </h4>
              <p>
                Les enquêtes préliminaires ne sont <strong>pas</strong> comptabilisées dans les
                totaux agrégés. N{"'"}importe qui peut porter plainte : une enquête préliminaire ne
                signifie pas qu{"'"}un juge a validé les accusations. Ces affaires restent visibles
                sur la fiche détaillée du politicien.
              </p>
            </div>
            <div className="rounded-lg border p-4">
              <h4 className="font-medium text-foreground mb-1">
                Procédures closes sans condamnation
              </h4>
              <p>
                Relaxe, acquittement, non-lieu et classement sans suite : la procédure s{"'"}est
                terminée sans condamnation. Ces issues favorables sont affichées séparément des
                condamnations et ne sont jamais présentées comme une mise en cause active.
              </p>
            </div>
            <div className="rounded-lg border p-4">
              <h4 className="font-medium text-foreground mb-1">
                Action publique éteinte par prescription
              </h4>
              <p>
                La prescription clôt la procédure sans condamnation, mais à la différence d{"'"}une
                relaxe ou d{"'"}un non-lieu, elle ne constitue pas une décision sur le fond. Elle
                est donc signalée distinctement, et non assimilée à une issue favorable au fond.
              </p>
            </div>
            <div className="rounded-lg border p-4">
              <h4 className="font-medium text-foreground mb-1">
                Implication directe et secondaire
              </h4>
              <p>
                Une personne n{"'"}est comptée à charge que lorsqu{"'"}elle est directement mise en
                cause, poursuivie ou condamnée. Une implication secondaire (témoin, rôle annexe) s
                {"'"}affiche sur sa fiche mais n{"'"}entre dans aucun compteur à charge. Les simples
                mentions dans une affaire tierce et les cas où la personne est victime ou plaignante
                sont exclus de ces compteurs au même titre.
              </p>
            </div>
            <div id="rattachement-parti" className="scroll-mt-24 rounded-lg border p-4">
              <h4 className="font-medium text-foreground mb-1">Rattachement à un parti</h4>
              <p>
                Le tableau des taux par parti compte des personnes : chaque personne condamnée
                définitivement est comptée dans le parti dont elle est membre aujourd{"'"}hui, même
                si elle appartenait à un autre parti au moment des faits. Le taux rapporte ainsi
                deux nombres portant sur les mêmes personnes, les membres actuels du parti. La liste
                des condamnations filtrée par parti réunit les personnes rattachées à ce parti
                aujourd{"'"}hui ou au moment des faits, et précise combien de condamnations relèvent
                d{"'"}un autre parti à l{"'"}époque. La fiche de chaque affaire indique le parti au
                moment des faits lorsqu{"'"}il est connu.
              </p>
            </div>
            <div className="rounded-lg border p-4">
              <h4 className="font-medium text-foreground mb-1">Décompte par politicien</h4>
              <p>
                Les statistiques globales ({'"'}élus condamnés{'"'}, {'"'}élus mis en cause{'"'})
                comptent le nombre de politiciens uniques concernés, pas le nombre total d{"'"}
                affaires.
              </p>
            </div>
          </div>
        </section>

        {/* Section 3b: Per-role counters on the politician page */}
        <section className="mb-12">
          <h3 className="text-xl font-display font-semibold mb-4">
            Compteurs d{"'"}affaires sur la fiche d{"'"}un politicien
          </h3>
          <p className="text-muted-foreground mb-6">
            La fiche d{"'"}un politicien expose plusieurs compteurs, qui ne mesurent pas la même
            chose. Ils sont volontairement distincts pour ne pas mélanger une mise en cause, une
            simple mention et une situation de victime.
          </p>
          <div className="space-y-3 text-sm text-muted-foreground">
            <div className="rounded-lg border p-4">
              <h4 className="font-medium text-foreground mb-1">
                Total des affaires publiées (tous rôles confondus)
              </h4>
              <p>
                Le compteur général recense toutes les affaires publiées impliquant la personne,
                quel que soit son rôle : mise en cause, simplement mentionnée, victime ou
                plaignante. Ce chiffre ne dit donc rien, à lui seul, du degré de mise en cause.
              </p>
            </div>
            <div className="rounded-lg border p-4">
              <h4 className="font-medium text-foreground mb-1">À charge (procédures validées)</h4>
              <p>
                Affaires où la personne est directement mise en cause et où un juge a validé la
                procédure : condamnations et procédures validées par un juge. Les enquêtes
                préliminaires en sont exclues.
              </p>
            </div>
            <div className="rounded-lg border p-4">
              <h4 className="font-medium text-foreground mb-1">Issues favorables</h4>
              <p>
                Affaires où la personne était mise en cause et dont la procédure s{"'"}est terminée
                sans condamnation : relaxe, acquittement, non-lieu, classement sans suite et
                prescription.
              </p>
            </div>
            <div className="rounded-lg border p-4">
              <h4 className="font-medium text-foreground mb-1">Simple mention</h4>
              <p>Affaires où la personne est citée sans être mise en cause ni poursuivie.</p>
            </div>
            <div className="rounded-lg border p-4">
              <h4 className="font-medium text-foreground mb-1">Victime ou plaignant</h4>
              <p>
                Affaires où la personne est victime ou a porté plainte. Ces affaires ne sont jamais
                comptées comme une mise en cause.
              </p>
            </div>
            <p className="text-xs">
              Ces compteurs ne se cumulent pas pour reconstituer le total : une enquête préliminaire
              visant directement la personne, par exemple, n{"'"}entre ni dans les affaires à charge
              (faute de validation par un juge), ni dans les issues favorables.
            </p>
          </div>
        </section>

        {/* Section 4: Presumption of innocence */}
        <section className="mb-12">
          <h3 className="text-xl font-display font-semibold mb-4">Présomption d{"'"}innocence</h3>
          <p className="text-muted-foreground text-sm">
            Conformément à l{"'"}article 9-1 du Code civil, toute personne mise en cause dans une
            procédure judiciaire est présumée innocente jusqu{"'"}à ce qu{"'"}elle ait été déclarée
            coupable par une décision de justice définitive. Cette mention apparaît systématiquement
            sur les fiches de politiciens concernés par des procédures en cours ou des condamnations
            non définitives. Le référencement d{"'"}une affaire sur Poligraph ne constitue en aucun
            cas un jugement de valeur.
          </p>
        </section>

        {/* Section 5: Victims/plaintiffs */}
        <section className="mb-12">
          <h3 className="text-xl font-display font-semibold mb-4">Victimes et plaignants</h3>
          <p className="text-muted-foreground text-sm">
            Lorsqu{"'"}un politicien est victime ou plaignant dans une affaire (violences, menaces,
            harcèlement), cette information est traitée séparément des affaires où il est mis en
            cause. Ces affaires ne sont jamais comptabilisées dans les indicateurs d{"'"}intégrité
            et apparaissent dans une section distincte sur le profil.
          </p>
        </section>

        {/* Section 6: Sources */}
        <section className="mb-8">
          <h3 className="text-xl font-display font-semibold mb-4">Sources</h3>
          <p className="text-muted-foreground text-sm">
            Chaque affaire judiciaire référencée sur Poligraph est documentée par au moins une
            source journalistique vérifiable (Le Monde, Mediapart, AFP, etc.). Les données
            officielles (Assemblée nationale, Sénat, gouvernement) prévalent sur les sources
            tierces. Chaque étape de la chronologie d{"'"}une affaire cite une source officielle ou
            l{"'"}un des{" "}
            <Link href="/methodologie/sources-medias" className="link-inline">
              médias admis comme sources
            </Link>
            . Pour plus de détails sur nos sources de données, consultez la page{" "}
            <Link href="/sources" className="link-inline">
              Sources et principes éditoriaux
            </Link>
            .
          </p>
        </section>
      </section>
    </main>
  );
}
