import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import {
  ARCOM_LICENSE_LABEL,
  PARTY_SPEAKING_TIME_PATH,
  PRESIDENTIAL_SPEAKING_TIME_PATH,
  PRESIDENTIAL_SPEAKING_TIME_RULE,
  SPEAKING_TIME_METHOD_PATH,
  SPEAKING_TIME_NIGHT_RULE,
  SPEAKING_TIME_PARTY_MIN_SHARE,
  SPEAKING_TIME_PARTY_MONTHS,
  SPEAKING_TIME_PROFILE_MONTHS,
} from "@/config/speaking-time";
import { isFeatureEnabled } from "@/lib/feature-flags";

const ARCOM_DATA_GOUV_URL = "https://www.data.gouv.fr/organizations/arcom/";
const ARCOM_PLURALISM_URL =
  "https://www.arcom.fr/pluralisme-politique-hors-periode-electorale-et-notion-de-personnalite-politique";

export const metadata: Metadata = {
  title: "Temps de parole des personnalités politiques : source et méthode",
  description:
    "D'où viennent les minutes de temps de parole affichées par Poligraph, comment un nom est rattaché à une fiche, et ce que dit la règle d'équité de l'Arcom pour la présidentielle 2027.",
  alternates: { canonical: SPEAKING_TIME_METHOD_PATH },
};

const sectionText = "mt-3 space-y-3 leading-relaxed text-muted-foreground-strong";

export default async function SpeakingTimeMethodologyPage() {
  const { recommendation, periods } = PRESIDENTIAL_SPEAKING_TIME_RULE;
  // The party view lives in the statistics section: linked only while that section is on.
  const partyViewLinked = await isFeatureEnabled("STATISTIQUES_SECTION");
  return (
    <main className="container mx-auto max-w-3xl px-4 pb-12 pt-4">
      <Breadcrumb
        items={[{ label: "Méthodologie", href: "/methodologie" }, { label: "Temps de parole" }]}
      />

      <header className="mb-8">
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          Temps de parole : source et méthode
        </h1>
        <p className="mt-3 text-lg leading-relaxed text-muted-foreground-strong">
          Poligraph affiche les minutes relevées par l{"'"}Arcom, sans les recalculer ni les
          commenter.
        </p>
      </header>

      <div className="space-y-10">
        <section aria-labelledby="source-title">
          <h2 id="source-title" className="font-display text-2xl font-bold">
            La source
          </h2>
          <div className={sectionText}>
            <p>
              Les chaînes de télévision et les radios déclarent chaque mois à l{"'"}Arcom le temps
              de parole des personnalités politiques. L{"'"}Arcom contrôle ces relevés et les
              publie. Poligraph lit uniquement les fichiers que l{"'"}Arcom dépose elle-même sur{" "}
              <a
                href={ARCOM_DATA_GOUV_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="link-inline"
              >
                data.gouv.fr
              </a>
              , sous {ARCOM_LICENSE_LABEL}.
            </p>
            <p>
              Hors élection, un fichier donne pour chaque personnalité son temps par antenne et par
              type d{"'"}émission (journaux, magazines, autres programmes), pour un mois. Les
              fichiers arrivent avec plusieurs mois de retard. Une fiche montre les{" "}
              {SPEAKING_TIME_PROFILE_MONTHS} derniers mois publiés.
            </p>
            <p>
              Pendant une élection, l{"'"}Arcom publie des relevés cumulés par période, qui
              distinguent le temps du candidat, celui de ses soutiens et, à partir de la seconde
              période, le temps d{"'"}antenne. La{" "}
              <Link href={PRESIDENTIAL_SPEAKING_TIME_PATH} prefetch={false} className="link-inline">
                page des candidats
              </Link>{" "}
              affiche le dernier relevé de chaque période, avec ses dates telles que le fichier les
              donne.
            </p>
          </div>
        </section>

        <section aria-labelledby="rattachement-title">
          <h2 id="rattachement-title" className="font-display text-2xl font-bold">
            Rattacher un nom à une fiche
          </h2>
          <div className={sectionText}>
            <p>
              L{"'"}Arcom publie un nom et une appartenance politique, sans identifiant. Un nom est
              rattaché à une fiche quand il correspond, accents et majuscules mis à part, au nom d
              {"'"}une seule fiche publiée. Quand plusieurs fiches portent le même nom, aucune ne
              reçoit les minutes tant qu{"'"}une personne de Poligraph n{"'"}a pas vérifié le bon
              rattachement. Un nom sans fiche n{"'"}apparaît nulle part.
            </p>
            <p>
              Chaque bloc rappelle le nom tel que l{"'"}Arcom l{"'"}a écrit, pour que chacun puisse
              vérifier le rattachement. Une erreur se signale depuis la fiche.
            </p>
          </div>
        </section>

        <section aria-labelledby="partis-title">
          <h2 id="partis-title" className="font-display text-2xl font-bold">
            La répartition par parti
          </h2>
          <div className={sectionText}>
            <p>
              La{" "}
              {partyViewLinked ? (
                <Link href={PARTY_SPEAKING_TIME_PATH} prefetch={false} className="link-inline">
                  vue par parti
                </Link>
              ) : (
                "vue par parti"
              )}{" "}
              additionne les fichiers mensuels des {SPEAKING_TIME_PARTY_MONTHS} derniers mois
              publiés, toutes antennes et tous types d{"'"}émission confondus, par appartenance
              politique telle que l{"'"}Arcom l{"'"}écrit pour chaque personnalité. Une part est le
              temps d{"'"}une appartenance divisé par le total compté. Les appartenances sous{" "}
              {`${(SPEAKING_TIME_PARTY_MIN_SHARE * 100).toLocaleString("fr-FR")}\u00a0%`} sont
              regroupées, et détaillées sous la liste.
            </p>
            <p>
              L{"'"}exécutif regroupe les ministres, le Premier ministre et les propos du président
              de la République qui relèvent du débat politique national. Ses propos hors de ce
              débat, liés à ses fonctions régaliennes, sont relevés à part : comme l{"'"}Arcom,
              Poligraph ne les compte dans aucune part et affiche seulement leur durée.
            </p>
            <p>
              Ces parts ne sont pas le décompte de l{"'"}Arcom. Selon{" "}
              <a
                href={ARCOM_PLURALISM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="link-inline"
              >
                ses règles hors période électorale
              </a>{" "}
              (délibérations n° 2017-62 du 22 novembre 2017 et n° 2024-15 du 17 juillet 2024), elle
              apprécie chaque antenne séparément, par trimestre : le temps de l{"'"}exécutif doit y
              correspondre au tiers du total, et les partis doivent recevoir un temps équitable au
              regard de leur représentativité. Un total toutes antennes confondues ne dit pas si une
              antenne respecte ces règles.
            </p>
            <p>
              Le lien vers la page d{"'"}un parti est posé quand le nom de l{"'"}appartenance est
              celui d{"'"}un seul parti suivi par Poligraph, accents et majuscules mis à part, ou
              quand une personne de Poligraph a vérifié la correspondance. Sinon, l{"'"}appartenance
              reste sans lien.
            </p>
          </div>
        </section>

        <section aria-labelledby="regle-title">
          <h2 id="regle-title" className="font-display text-2xl font-bold">
            La règle pour la présidentielle 2027
          </h2>
          <div className={sectionText}>
            <p>
              Ce sont les chaînes qui répartissent le temps de parole. L{"'"}Arcom contrôle qu{"'"}
              elles respectent les principes fixés par sa{" "}
              <a
                href={recommendation.url}
                target="_blank"
                rel="noopener noreferrer"
                className="link-inline"
              >
                recommandation n° 2026-02 du 4 novembre 2026
              </a>
              . Avant la campagne officielle, la règle est l{"'"}équité, pas l{"'"}égalité : des
              temps différents peuvent respecter la règle. Voici les éléments que le texte retient.
            </p>
          </div>
          <div className="mt-4 space-y-4">
            {periods.map((period) => (
              <section
                key={period.id}
                aria-labelledby={`${period.id}-title`}
                className="rounded-lg border bg-card p-4"
              >
                <h3 id={`${period.id}-title`} className="font-display text-lg font-bold">
                  {period.label}
                </h3>
                <p className="text-sm text-muted-foreground-strong">{period.dates}</p>
                <p className="mt-2 text-sm font-semibold">{period.rule}</p>
                {period.criteria.length > 0 && (
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-muted-foreground-strong">
                    {period.criteria.map((criterion) => (
                      <li key={criterion}>{criterion}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground-strong">
            Les dates de la recommandation ont été fixées avant que l{"'"}élection soit avancée aux
            11 et 25 avril 2027. Poligraph n{"'"}affiche que les dates écrites dans les fichiers de
            l{"'"}Arcom.
          </p>
        </section>

        <section aria-labelledby="limites-title">
          <h2 id="limites-title" className="font-display text-2xl font-bold">
            Ce que ces chiffres ne disent pas
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-muted-foreground-strong">
            <li>
              Poligraph ne dit jamais qu{"'"}un écart est justifié ni qu{"'"}il est un manquement.
              Seule l{"'"}Arcom apprécie le respect de la règle, et ses décisions sont publiques.
            </li>
            <li>Le temps de parole ne dit rien du ton ni du contenu des interventions.</li>
            <li>
              Les relevés couvrent les antennes suivies par l{"'"}Arcom, pas les réseaux sociaux ni
              la presse écrite.
            </li>
            <li>
              Il n{"'"}y a ni note ni classement des personnes : les noms sont rangés par ordre
              alphabétique. Seule la vue par parti range les appartenances par durée, pour lire la
              répartition.
            </li>
            <li>
              Depuis le 1er octobre 2026, l{"'"}Arcom ne compte plus les propos diffusés entre
              minuit et 5 h 59 (
              <a
                href={SPEAKING_TIME_NIGHT_RULE.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="link-inline"
              >
                {SPEAKING_TIME_NIGHT_RULE.sourceLabel}
                <span className="sr-only"> (ouvre un nouvel onglet)</span>
              </a>
              ) : les relevés postérieurs ne se comparent pas directement aux précédents. La vue par
              parti le signale quand sa période couvre ce changement.
            </li>
          </ul>
        </section>
      </div>
    </main>
  );
}
