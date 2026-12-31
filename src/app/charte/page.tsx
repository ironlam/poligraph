import { Metadata } from "next";
import Link from "next/link";

const CHARTER_VERSION_DATE = "31 décembre 2026";

export const metadata: Metadata = {
  title: "Charte éditoriale",
  description:
    "Les règles que Poligraph suit pour tout ce qu'il publie : sources, indépendance, financement, présomption d'innocence, corrections, droit de réponse et plaintes.",
  alternates: { canonical: "/charte" },
};

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <li>
      <strong className="text-foreground">{label}</strong> {children}
    </li>
  );
}

export default function ChartePage() {
  return (
    <main className="container mx-auto max-w-3xl px-4 py-12">
      <h1 className="mb-3 font-display text-3xl font-extrabold tracking-tight">
        Charte éditoriale de Poligraph
      </h1>
      <p className="mb-10 text-muted-foreground">
        Version du {CHARTER_VERSION_DATE}. Cette charte fixe les règles que Poligraph s&apos;engage
        à suivre pour tout ce qu&apos;il publie : fiches, votes, affaires, fact-checks repris,
        programmes, articles, vidéos et newsletters.
      </p>

      <div className="prose prose-gray max-w-none space-y-10">
        <section>
          <h2 className="mb-4 text-xl font-semibold">Préambule</h2>
          <div className="space-y-3 text-muted-foreground">
            <p>
              Poligraph (poligraph.fr) est édité par l&apos;Association Sankofa, association loi
              1901 (RNA W931031256), dont le siège est à Épinay-sur-Seine (93800). Le directeur de
              la publication est Lamine Diaby.
            </p>
            <p>
              La charte s&apos;applique à toute personne qui contribue au contenu de Poligraph,
              bénévole ou rémunérée, ainsi qu&apos;aux outils automatisés qui préparent des données
              avant publication. Elle s&apos;appuie sur la Déclaration des devoirs et des droits des
              journalistes (Charte de Munich, 1971) et sur la norme Journalism Trust Initiative.
            </p>
          </div>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">Mission et principes</h2>
          <p className="text-muted-foreground">
            Poligraph rend lisibles les informations publiques sur les responsables politiques
            français, pour que chacun puisse vérifier par lui-même. Quatre principes guident chaque
            publication.
          </p>
          <ul className="mt-3 list-disc space-y-2 pl-6 text-muted-foreground">
            <Item label="Exactitude.">
              Chaque information publiée renvoie à sa source, en priorité une donnée publique
              officielle. Ce qui n&apos;est pas vérifiable n&apos;est pas publié.
            </Item>
            <Item label="Indépendance.">
              Aucun parti, élu, financeur ou partenaire n&apos;intervient dans les choix éditoriaux.
            </Item>
            <Item label="Équité.">
              Les mêmes critères s&apos;appliquent à tous les élus et à tous les partis, quelle que
              soit leur couleur politique. Poligraph ne donne pas de consigne de vote.
            </Item>
            <Item label="Responsabilité.">
              Poligraph corrige ses erreurs de façon visible, ouvre un droit de réponse et rend
              publics son code, ses sources et sa méthode.
            </Item>
          </ul>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">
            Indépendance, financement et conflits d&apos;intérêts
          </h2>
          <p className="text-muted-foreground">
            Poligraph n&apos;accepte aucun financement qui donnerait un droit de regard sur son
            contenu.
          </p>
          <h3 className="mt-6 mb-2 text-base font-semibold">Financement</h3>
          <ul className="list-disc space-y-2 pl-6 text-muted-foreground">
            <li>
              Les recettes possibles sont les dons de particuliers, les cotisations des membres de
              l&apos;association, des subventions publiques et des services rendus (par exemple un
              accès professionnel aux données). Aucune ne peut être liée à une demande sur le
              contenu.
            </li>
            <li>
              Poligraph refuse tout don, subvention ou contrat venant d&apos;un parti politique,
              d&apos;un candidat, d&apos;un élu agissant à ce titre ou d&apos;un groupe
              parlementaire.
            </li>
            <li>
              Poligraph n&apos;affiche pas de publicité et ne perçoit aucun revenu publicitaire, ni
              sur le site ni sur sa chaîne YouTube. Si la chaîne était un jour monétisée, ce revenu
              serait déclaré dans le bilan annuel des recettes.
            </li>
            <li>
              Les recettes de l&apos;année et leur répartition par source sont publiées chaque
              année, ainsi que tout don supérieur à un seuil fixé par le bureau, avec le nom du
              donateur s&apos;il l&apos;accepte.
            </li>
          </ul>
          <h3 className="mt-6 mb-2 text-base font-semibold">Conflits d&apos;intérêts</h3>
          <ul className="list-disc space-y-2 pl-6 text-muted-foreground">
            <li>
              Toute personne qui contribue au contenu déclare au directeur de la publication ses
              engagements politiques (adhésion, candidature, mandat, emploi auprès d&apos;un élu) et
              ses liens d&apos;affaires ou personnels avec une personne ou une organisation traitée.
            </li>
            <li>
              Une personne en conflit d&apos;intérêts ne traite pas le sujet concerné. Si personne
              d&apos;autre ne peut le traiter, le lien est indiqué au lecteur sur la page.
            </li>
            <li>
              Les membres du bureau ne peuvent pas exercer de mandat électif ni de responsabilité
              dans un parti politique pendant leur mandat au bureau.
            </li>
            <li>
              Les décisions éditoriales relèvent du seul directeur de la publication. Ni
              l&apos;assemblée générale, ni un financeur, ni un partenaire ne peut demander la
              publication, la modification ou le retrait d&apos;un contenu, en dehors des procédures
              de correction et de droit de réponse.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">Exactitude et vérification</h2>
          <p className="text-muted-foreground">
            Aucune information n&apos;est publiée sans une source que le lecteur peut ouvrir.
          </p>
          <ul className="mt-3 list-disc space-y-2 pl-6 text-muted-foreground">
            <Item label="Données officielles d'abord.">
              Les données de l&apos;Assemblée nationale, du Sénat, du Gouvernement, du Parlement
              européen et de la HATVP priment sur toute source tierce. Chaque donnée garde la trace
              de sa source d&apos;origine.
            </Item>
            <Item label="Affaires judiciaires.">
              Chaque affaire est documentée par au moins une source journalistique vérifiable, issue
              d&apos;un{" "}
              <Link href="/methodologie/sources-medias" className="underline">
                média admis comme source
              </Link>
              . Une décision de justice publique complète cette source sans la remplacer. La
              déclaration d&apos;une partie seule ne suffit pas. Le statut judiciaire exact est
              toujours indiqué (enquête, mise en examen, jugement, appel, condamnation définitive).
            </Item>
            <Item label="Chiffres et statistiques.">
              Un chiffre est publié avec sa source, sa date et son périmètre. Les comptages agrégés
              suivent une méthode publiée dans la{" "}
              <Link href="/methodologie" className="underline">
                méthodologie
              </Link>
              .
            </Item>
            <Item label="Fact-checks.">
              Poligraph reprend le verdict des rédactions de fact-checking et n&apos;en produit
              aucun. Le nom de la rédaction et le lien vers son article accompagnent chaque verdict.
            </Item>
            <Item label="Images, vidéos et sons externes.">
              Un contenu externe n&apos;est utilisé que si son origine est connue et vérifiée, avec
              son crédit.
            </Item>
            <Item label="Intelligence artificielle.">
              L&apos;IA sert à classer, à repérer des mentions dans la presse, à extraire des
              propositions de programmes et à préparer des données. Aucune production de l&apos;IA
              n&apos;est publiée comme un fait sans source ni relecture humaine. Les contenus
              extraits avec l&apos;aide de l&apos;IA sont signalés comme tels.
            </Item>
            <Item label="Signature.">
              Les articles et vidéos indiquent leur auteur. Les données publiées automatiquement
              indiquent leur source et leur date de mise à jour.
            </Item>
            <Item label="Algorithmes.">
              Le classement des résultats de recherche et des fiches suit des règles publiées dans
              le{" "}
              <a
                href="https://github.com/ironlam/poligraph"
                className="underline"
                target="_blank"
                rel="noopener noreferrer"
              >
                code source
              </a>
              . Aucun algorithme ne met en avant un parti ou un élu.
            </Item>
            <Item label="Révision.">
              Le directeur de la publication revoit au moins une fois par an l&apos;application de
              cette charte et publie un bilan des corrections.
            </Item>
          </ul>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">
            Présomption d&apos;innocence, vie privée et sources
          </h2>
          <p className="text-muted-foreground">
            Toute personne visée par une procédure en cours est présumée innocente, et cette mention
            figure sur chaque fiche concernée.
          </p>
          <ul className="mt-3 list-disc space-y-2 pl-6 text-muted-foreground">
            <li>
              Seule une condamnation définitive établit la culpabilité. Les compteurs agrégés
              n&apos;incluent que les affaires validées par un juge, pas les enquêtes préliminaires.
            </li>
            <li>
              Poligraph ne publie que des informations liées à l&apos;activité publique des
              personnes. Il ne publie ni adresse personnelle, ni information sur la santé, la
              famille ou la vie privée, sauf si elle figure dans une déclaration publique
              obligatoire (HATVP) ou dans une décision de justice publique et qu&apos;elle a un
              intérêt public.
            </li>
            <li>
              Les victimes, les mineurs et les personnes vulnérables ne sont jamais nommés ni
              identifiables. Les contenus violents ou choquants ne sont pas reproduits, seulement
              décrits si c&apos;est nécessaire.
            </li>
            <li>
              Une source anonyme n&apos;est utilisée que si l&apos;information est confirmée par un
              document ou une deuxième source. La raison de l&apos;anonymat est indiquée au lecteur.
            </li>
            <li>
              Poligraph s&apos;appuie sur des sources variées : données officielles, plusieurs
              titres de presse nationale et régionale, et plusieurs rédactions de fact-checking.
              Aucune source ne paie pour être citée.
            </li>
            <li>
              Les données personnelles sont traitées selon le RGPD. Les droits d&apos;accès, de
              rectification et d&apos;opposition s&apos;exercent à{" "}
              <a href="mailto:contact@poligraph.fr" className="underline">
                contact@poligraph.fr
              </a>
              .
            </li>
          </ul>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">Corrections, droit de réponse et plaintes</h2>
          <p className="text-muted-foreground">
            Toute erreur signalée est examinée sous 7 jours, et toute erreur confirmée est corrigée
            sur la page où elle a été publiée.
          </p>
          <ol className="mt-3 list-decimal space-y-2 pl-6 text-muted-foreground">
            <Item label="Signaler.">
              Le public, et toute personne citée, signale une erreur par le{" "}
              <Link href="/signaler" className="underline">
                formulaire de signalement
              </Link>{" "}
              ou à{" "}
              <a href="mailto:contact@poligraph.fr" className="underline">
                contact@poligraph.fr
              </a>
              .
            </Item>
            <Item label="Examiner.">
              Le directeur de la publication vérifie le signalement contre la source et répond à
              l&apos;auteur s&apos;il a laissé une adresse.
            </Item>
            <Item label="Corriger.">
              Une erreur importante est corrigée sur la même URL, avec une mention datée de la
              correction. Les corrections apparaissent aussi dans le{" "}
              <Link href="/changelog" className="underline">
                journal des évolutions
              </Link>
              .
            </Item>
            <Item label="Droit de réponse.">
              Toute personne nommée dispose du droit de réponse prévu par l&apos;article 1-1, III de
              la loi du 21 juin 2004 pour la confiance dans l&apos;économie numérique. La réponse
              est publiée dans les trois jours suivant une demande recevable et reste accessible
              depuis le contenu concerné.
            </Item>
            <Item label="Plainte.">
              Une plainte pour manquement à cette charte s&apos;adresse à{" "}
              <a href="mailto:contact@poligraph.fr" className="underline">
                contact@poligraph.fr
              </a>
              . Elle reçoit une réponse motivée sous 30 jours. Si la plainte vise le travail du
              directeur de la publication, l&apos;autre co-président de l&apos;association
              l&apos;examine.
            </Item>
          </ol>
          <p className="mt-3 text-muted-foreground">
            Poligraph n&apos;a pas de médiateur à ce jour. Le public peut aussi saisir le{" "}
            <a
              href="https://cdjm.org"
              className="underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              Conseil de déontologie journalistique et de médiation (CDJM)
            </a>{" "}
            pour tout contenu de Poligraph.
          </p>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">Séparation des contenus</h2>
          <p className="text-muted-foreground">
            Le lecteur sait toujours s&apos;il lit une donnée, une analyse, une opinion ou un
            contenu fourni par un tiers.
          </p>
          <ul className="mt-3 list-disc space-y-2 pl-6 text-muted-foreground">
            <Item label="Données et analyses.">
              Les fiches et les données présentent des faits sourcés. Les articles d&apos;analyse et
              les vidéos explicatives sont signés et datés.
            </Item>
            <Item label="Opinion.">
              Une opinion, une tribune ou un commentaire est étiqueté comme tel et signé. Poligraph
              ne publie pas d&apos;opinion sous forme de donnée.
            </Item>
            <Item label="Contenu sponsorisé.">
              Poligraph ne publie pas de contenu sponsorisé. Si cela devait changer, ce contenu
              serait étiqueté « partenariat » de façon visible et tenu à l&apos;écart des pages de
              données.
            </Item>
            <Item label="Contenus de tiers.">
              Les articles de presse agrégés, les verdicts de fact-checking repris et les programmes
              des partis indiquent toujours leur auteur et renvoient à leur source.
            </Item>
            <Item label="Contributions du public.">
              Poligraph ne publie pas de contenu envoyé par le public sans vérification. Les
              signalements servent à corriger les données, jamais à publier un témoignage tel quel.
              Il n&apos;y a pas d&apos;espace de commentaires public sur le site.
            </Item>
          </ul>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">Sécurité, responsabilités et révision</h2>
          <p className="text-muted-foreground">
            Le directeur de la publication est responsable de l&apos;application de cette charte et
            la fait connaître à toute personne qui rejoint Poligraph.
          </p>
          <ul className="mt-3 list-disc space-y-2 pl-6 text-muted-foreground">
            <Item label="Sécurité.">
              La sécurité physique et numérique des contributeurs est une priorité. Un contributeur
              menacé ou exposé à des contenus éprouvants peut demander à se retirer d&apos;un sujet,
              et le signale au directeur de la publication. Les menaces reçues sont conservées et
              signalées aux autorités.
            </Item>
            <Item label="Contributeurs.">
              Chaque nouveau contributeur lit cette charte et s&apos;engage à la respecter avant sa
              première contribution. Un contributeur extérieur rémunéré signe un contrat qui
              garantit son indépendance éditoriale.
            </Item>
            <Item label="Conseil juridique.">
              En cas de doute sur un risque de diffamation, d&apos;atteinte à la vie privée ou de
              non-respect de la présomption d&apos;innocence, le contenu n&apos;est pas publié avant
              un avis extérieur.
            </Item>
            <Item label="Révision.">
              La charte est revue au moins une fois par an par le bureau de l&apos;association.
              Chaque version est datée et publiée sur poligraph.fr, et les changements sont notés
              dans le journal des évolutions.
            </Item>
          </ul>
        </section>
      </div>

      <p className="mt-12 text-sm text-muted-foreground">
        Version du {CHARTER_VERSION_DATE}. Voir aussi les{" "}
        <Link href="/sources" className="underline">
          sources et principes
        </Link>{" "}
        et les{" "}
        <Link href="/mentions-legales" className="underline">
          mentions légales
        </Link>
        .
      </p>
    </main>
  );
}
