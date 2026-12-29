import { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Politique de confidentialité",
  description:
    "Traitements de données liés au site, à la newsletter, aux dons, à l'API et au serveur MCP PoliGraph.",
  alternates: { canonical: "/confidentialite" },
};

export default function ConfidentialitePage() {
  return (
    <main className="container mx-auto max-w-3xl px-4 py-12">
      <h1 className="mb-3 font-display text-3xl font-extrabold tracking-tight">
        Politique de confidentialité
      </h1>
      <p className="mb-10 text-muted-foreground">
        Cette page décrit les traitements de données associés aux services PoliGraph. Elle ne
        remplace ni les conditions d&apos;utilisation ni les mentions légales.
      </p>

      <div className="prose prose-gray max-w-none space-y-10">
        <section>
          <h2 className="mb-4 text-xl font-semibold">Responsable du traitement</h2>
          <p className="text-muted-foreground">
            <strong>Association Sankofa</strong>, association loi 1901, RNA W931031256
            <br />
            93800 Épinay-sur-Seine, France
            <br />
            <a href="mailto:contact@poligraph.fr" className="underline">
              contact@poligraph.fr
            </a>
          </p>
          <p className="mt-3 text-muted-foreground">
            Aucun délégué à la protection des données distinct n&apos;est actuellement déclaré. Les
            demandes relatives aux données personnelles sont reçues à l&apos;adresse ci-dessus.
          </p>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">Services couverts</h2>
          <ul className="list-disc space-y-2 pl-6 text-muted-foreground">
            <li>le site principal poligraph.fr et ses pages publiques ;</li>
            <li>la newsletter PoliGraph, sur inscription volontaire ;</li>
            <li>les dons ouverts volontairement auprès de HelloAsso ;</li>
            <li>l&apos;API publique de poligraph.fr ;</li>
            <li>la page d&apos;accueil statique de mcp.poligraph.fr ;</li>
            <li>le serveur MCP disponible sur mcp.poligraph.fr ;</li>
            <li>
              les connecteurs utilisés depuis Claude, ChatGPT ou un autre client compatible MCP ;
            </li>
            <li>les demandes de support envoyées par email.</li>
          </ul>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">Serveur MCP et connecteurs</h2>
          <p className="rounded-lg border bg-muted/30 p-4 text-center font-medium">
            Client Claude, ChatGPT ou autre client MCP → mcp.poligraph.fr → API publique
            poligraph.fr
          </p>
          <div className="mt-4 space-y-3 text-muted-foreground">
            <p>
              Le serveur MCP ne demande aucun compte PoliGraph et n&apos;utilise aucune
              authentification dans son état actuel. Sa page d&apos;accueil est statique et
              n&apos;utilise ni cookie ni outil de mesure d&apos;audience.
            </p>
            <p>
              Les requêtes et les paramètres nécessaires sont traités transitoirement afin
              d&apos;interroger l&apos;API publique et de répondre au client. Le serveur MCP ne
              prévoit aucune conservation applicative dédiée du contenu de ces requêtes.
            </p>
            <p>
              Les journaux applicatifs du serveur MCP signalent les erreurs de transport, les
              erreurs de configuration et les origines refusées. Ils contiennent l&apos;heure et le
              type d&apos;événement. Lors d&apos;un refus, ils peuvent aussi indiquer le motif et
              l&apos;origine HTTP normalisée. Le serveur ne journalise pas les arguments, les
              identifiants JSON-RPC, le User-Agent ni l&apos;en-tête Accept.
            </p>
            <p>
              En cas d&apos;erreur de l&apos;API publique, ses journaux techniques peuvent contenir
              l&apos;URL appelée et les paramètres de recherche transmis par le serveur MCP.
            </p>
            <p>
              L&apos;hébergeur peut traiter les données techniques nécessaires à l&apos;acheminement
              et à la sécurité de la requête, notamment une adresse IP. Ces données relèvent aussi
              des systèmes et politiques de l&apos;hébergeur.
            </p>
            <p>
              PoliGraph n&apos;utilise pas les requêtes MCP pour établir un profil politique de
              l&apos;utilisateur. Elles ne sont ni revendues, ni utilisées à des fins publicitaires,
              ni déclarées comme données d&apos;entraînement d&apos;un modèle par PoliGraph.
            </p>
            <p>
              L&apos;utilisation de Claude, ChatGPT ou d&apos;un autre client reste également régie
              par les conditions et la politique de confidentialité de la plateforme choisie. Cette
              page ne décrit pas les traitements réalisés par ces plateformes.
            </p>
          </div>
        </section>

        <section id="newsletter">
          <h2 className="mb-4 text-xl font-semibold">Newsletter</h2>
          <div className="space-y-3 text-muted-foreground">
            <p>
              L&apos;inscription repose sur le consentement. L&apos;adresse email est obligatoire.
              Le code postal et l&apos;identifiant du député de la circonscription sont facultatifs.
              Les réponses au quiz de la boussole parlementaire ne sont pas conservées avec
              l&apos;adresse email.
            </p>
            <p>
              Ces informations servent à envoyer la newsletter hebdomadaire et, lorsque les champs
              facultatifs sont renseignés, à personnaliser son contenu avec les votes du député.
              Elles ne font l&apos;objet d&apos;aucun usage commercial, d&apos;aucune revente ni
              d&apos;aucun partage avec des tiers commerciaux.
            </p>
            <p>
              Mailjet assure l&apos;envoi, Vercel l&apos;hébergement du service et Supabase le
              stockage applicatif associé. L&apos;adresse email est traitée par ces services dans la
              mesure nécessaire à leur rôle.
            </p>
            <p>
              La newsletter éditoriale de Poligraph, publiée tous les quinze jours, est hébergée par
              Substack. L&apos;abonnement se fait directement sur Substack, qui traite alors
              l&apos;adresse email selon sa propre politique de confidentialité. Le site ne transmet
              aucune donnée à Substack et ne charge rien depuis ce service avant un clic.
            </p>
          </div>
        </section>

        <section id="retours">
          <h2 className="mb-4 text-xl font-semibold">Formulaire de retour</h2>
          <div className="space-y-3 text-muted-foreground">
            <p>
              Le formulaire de la page « Signaler une erreur » enregistre la nature du retour, le
              message, le chemin de la page concernée (sans paramètres de requête) et, si la
              personne le souhaite, une adresse email pour recevoir une réponse. Aucun compte
              n&apos;est demandé et l&apos;adresse IP n&apos;est pas conservée avec le message.
            </p>
            <p>
              Le message est lu par l&apos;équipe. L&apos;adresse email est effacée dès que le
              retour est traité. Le message n&apos;est transmis à aucun service tiers.
            </p>
          </div>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">Don en ligne</h2>
          <p className="text-muted-foreground">
            Le formulaire HelloAsso est chargé uniquement lorsque l&apos;utilisateur choisit de
            l&apos;ouvrir. HelloAsso traite alors les données nécessaires au paiement et à
            l&apos;émission du don selon ses propres conditions. Les obligations administratives et
            comptables applicables à l&apos;Association Sankofa restent prises en compte.
          </p>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">Vidéos YouTube</h2>
          <div className="space-y-3 text-muted-foreground">
            <p>
              Les vidéos de la chaîne Poligraph sont chargées uniquement lorsque l&apos;utilisateur
              clique sur « Lire la vidéo ». Avant ce clic, aucune requête n&apos;est envoyée à
              YouTube. Le lecteur utilise le domaine youtube-nocookie.com : YouTube (Google) traite
              ensuite les données de lecture selon ses propres conditions.
            </p>
          </div>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">Finalités et bases légales</h2>
          <ul className="list-disc space-y-3 pl-6 text-muted-foreground">
            <li>
              <strong>Fournir et sécuriser le site, l&apos;API et le serveur MCP :</strong> intérêt
              légitime de l&apos;association à proposer et maintenir le service.
            </li>
            <li>
              <strong>Diagnostiquer les erreurs et prévenir les abus :</strong> intérêt légitime lié
              à la sécurité et à la disponibilité du service.
            </li>
            <li>
              <strong>
                Répondre aux demandes de support, de rectification et de droit de réponse :
              </strong>{" "}
              traitement de la demande et intérêt légitime de l&apos;association.
            </li>
            <li>
              <strong>Formulaire de retour :</strong> intérêt légitime de l&apos;association à
              corriger ses données ; l&apos;adresse email facultative sert uniquement à répondre.
            </li>
            <li>
              <strong>Journal des modifications de l&apos;administration :</strong> l&apos;adresse
              IP et le navigateur sont effacés au bout de six mois ; la trace de la modification est
              conservée.
            </li>
            <li>
              <strong>Newsletter :</strong> consentement de la personne inscrite.
            </li>
            <li>
              <strong>Don :</strong> traitement nécessaire à la demande de l&apos;utilisateur et
              respect des obligations administratives applicables.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">Destinataires et prestataires</h2>
          <ul className="list-disc space-y-3 pl-6 text-muted-foreground">
            <li>
              <strong>Vercel :</strong> hébergement, acheminement et logs techniques du site et du
              serveur MCP.
            </li>
            <li>
              <strong>Supabase :</strong> base de données du site principal et de l&apos;API
              publique. Le serveur MCP ne se connecte pas directement à cette base.
            </li>
            <li>
              <strong>Umami :</strong> mesure d&apos;audience et de vitesse d&apos;affichage des
              pages, sans cookie, sur le site principal, pas sur la page d&apos;accueil MCP.
            </li>
            <li>
              <strong>Mailjet :</strong> inscription et envoi de la newsletter hebdomadaire.
            </li>
            <li>
              <strong>Substack :</strong> abonnement et envoi de la newsletter éditoriale, depuis le
              site de Substack.
            </li>
            <li>
              <strong>HelloAsso :</strong> traitement du don lorsqu&apos;un utilisateur choisit
              d&apos;ouvrir le formulaire correspondant.
            </li>
            <li>
              <strong>YouTube (Google) :</strong> lecture des vidéos de la chaîne lorsqu&apos;un
              utilisateur clique sur « Lire la vidéo ».
            </li>
          </ul>
          <p className="mt-3 text-muted-foreground">
            Chaque prestataire intervient uniquement pour les services qui le concernent. Cette
            liste ne signifie pas que chacun reçoit toutes les catégories de données.
          </p>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">Conservation</h2>
          <ul className="list-disc space-y-3 pl-6 text-muted-foreground">
            <li>
              <strong>Contenu des requêtes MCP :</strong> aucune conservation applicative dédiée par
              le serveur MCP.
            </li>
            <li>
              <strong>Logs techniques :</strong> conservation selon l&apos;offre Vercel active et
              ses options. Les durées publiées par Vercel vont actuellement d&apos;une heure à
              trente jours selon l&apos;offre et les options. PoliGraph ne présente pas ici
              d&apos;offre particulière comme étant celle actuellement active.
            </li>
            <li>
              <strong>Support :</strong> pendant le temps nécessaire au traitement de la demande,
              puis selon les obligations applicables ou le besoin de conserver une preuve utile.
            </li>
            <li>
              <strong>Formulaire de retour :</strong> l&apos;adresse email est effacée quand le
              retour est traité ; le message est conservé pour garder la trace des corrections
              apportées.
            </li>
            <li>
              <strong>Journal des modifications de l&apos;administration :</strong> l&apos;adresse
              IP et le navigateur sont effacés au bout de six mois ; la trace de la modification est
              conservée.
            </li>
            <li>
              <strong>Newsletter :</strong> jusqu&apos;au désabonnement, avec suppression
              automatique après douze newsletters consécutives sans ouverture.
            </li>
            <li>
              <strong>Dons :</strong> selon les règles de HelloAsso et les obligations comptables
              applicables à l&apos;association.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">Transferts hors Union européenne</h2>
          <p className="text-muted-foreground">
            Les informations publiques actuelles mentionnent notamment Vercel aux États-Unis et une
            infrastructure Supabase à Singapour. Certains services peuvent donc impliquer des
            traitements hors de l&apos;Union européenne selon leur configuration et leurs propres
            garanties contractuelles. PoliGraph ne garantit pas une localisation exclusivement
            européenne de tous les traitements.
          </p>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">Vos droits</h2>
          <p className="text-muted-foreground">
            Selon le traitement et lorsque le droit concerné est applicable, vous pouvez demander
            l&apos;accès, la rectification, l&apos;effacement, la limitation ou vous opposer au
            traitement. Le consentement à la newsletter peut être retiré à tout moment, notamment
            par le lien de désabonnement présent dans chaque email.
          </p>
          <p className="mt-3 text-muted-foreground">
            Écrivez à{" "}
            <a href="mailto:contact@poligraph.fr" className="font-semibold underline">
              contact@poligraph.fr
            </a>
            . Vous pouvez également saisir la{" "}
            <a
              href="https://www.cnil.fr"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              CNIL
            </a>
            .
          </p>
        </section>

        <section id="personnes-citees" className="scroll-mt-24">
          <h2 className="mb-4 text-xl font-semibold">
            Personnes citées dans une affaire judiciaire
          </h2>
          <div className="space-y-3 text-muted-foreground">
            <p>
              Cette information s{"'"}adresse aux personnes dont le nom figure sur une fiche d{"'"}
              affaire. Elles ne sont pas prévenues une par une : la loi permet alors de rendre l
              {"'"}information publique (article 14, paragraphe 5, du RGPD).
            </p>
            <ul className="list-disc space-y-2 pl-6">
              <li>
                <strong>Responsable :</strong> association Sankofa, éditrice de PoliGraph.
              </li>
              <li>
                <strong>Finalité :</strong> informer le public sur la probité des personnes exerçant
                ou ayant exercé une fonction politique.
              </li>
              <li>
                <strong>Données :</strong> identité et fonctions publiques, nature de la procédure,
                son étape, la décision et la peine quand elles sont publiques, rôle de la personne
                dans la procédure, sources.
              </li>
              <li>
                <strong>Sources :</strong> articles de presse admis, décisions de justice publiées
                et données ouvertes. Aucune fiche ne repose sur un réseau social ou un forum.
              </li>
              <li>
                <strong>Publication :</strong> toujours après validation humaine, avec au moins une
                source vérifiable. Aucun rattachement n{"'"}est publié sur un score automatique.
              </li>
              <li>
                <strong>Durée :</strong> tant que l{"'"}information sert l{"'"}information du
                public. Les fiches anciennes sont réexaminées régulièrement (voir la{" "}
                <Link href="/methodologie#conservation-et-droits" className="underline">
                  méthodologie
                </Link>
                ).
              </li>
              <li>
                <strong>Vos droits :</strong> accès, rectification, opposition, effacement, droit de
                réponse. Écrivez à{" "}
                <a href="mailto:contact@poligraph.fr" className="font-semibold underline">
                  contact@poligraph.fr
                </a>{" "}
                en indiquant la fiche concernée. Nous répondons dans un délai d{"'"}un mois au plus.
                Vous pouvez aussi saisir la{" "}
                <a
                  href="https://www.cnil.fr/fr/adresser-une-plainte"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  CNIL
                </a>
                .
              </li>
            </ul>
          </div>
        </section>

        <section>
          <h2 className="mb-4 text-xl font-semibold">
            Données publiques sur les responsables politiques
          </h2>
          <p className="text-muted-foreground">
            PoliGraph publie des données issues de sources publiques dans un objectif
            d&apos;information citoyenne. La provenance et les règles éditoriales sont présentées
            dans les pages{" "}
            <Link href="/sources" className="underline">
              Sources
            </Link>
            ,{" "}
            <Link href="/methodologie" className="underline">
              Méthodologie
            </Link>{" "}
            et{" "}
            <Link href="/mentions-legales" className="underline">
              Mentions légales
            </Link>
            .
          </p>
        </section>
      </div>

      <p className="mt-12 text-sm text-muted-foreground">Dernière mise à jour : Décembre 2026</p>
    </main>
  );
}
