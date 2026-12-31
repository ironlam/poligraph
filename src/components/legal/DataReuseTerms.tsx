import Link from "next/link";
import { DATA_GOUV_ORGANIZATION_URL, DATA_REUSE_TERMS_PATH } from "@/config/site";

/**
 * Data reuse terms. The single wording rendered by /docs/api, /mentions-legales and
 * /conditions-utilisation: the three pages used to state three different regimes.
 * The legal reasoning lives in docs/LEGAL.md §8.
 */
export function DataReuseTerms({
  className,
  linkToDocs = true,
}: {
  className?: string;
  linkToDocs?: boolean;
}) {
  return (
    <div className={className}>
      <p>
        L{"'"}Association Sankofa, éditrice de Poligraph, est le producteur de la base de données
        constituée par le site, au sens des articles L341-1 et suivants du Code de la propriété
        intellectuelle. Cette base couvre le travail que Poligraph ajoute aux sources : mesures de
        programme extraites et relues, rapprochements entre mesures et dossiers législatifs,
        classification thématique, qualification et sourçage. Les textes éditoriaux originaux
        relèvent du droit d{"'"}auteur.
      </p>
      <p className="mt-3">
        Les données publiques d{"'"}origine (Assemblée nationale, Sénat, HATVP, data.gouv.fr)
        restent sous leur propre licence, le plus souvent la Licence Ouverte d{"'"}Etalab. Elles
        peuvent être obtenues directement auprès de leurs producteurs, que Poligraph cite.
      </p>
      <ul className="mt-3 list-disc space-y-2 pl-6">
        <li>
          La réutilisation est autorisée à des fins pédagogiques, journalistiques et de recherche,
          avec la citation de Poligraph et un lien vers la page concernée.
        </li>
        <li>
          L{"'"}extraction ou la republication d{"'"}une partie substantielle du corpus, en une fois
          ou par extractions répétées, demande un accord écrit préalable.
        </li>
        <li>Toute réutilisation commerciale demande un accord écrit préalable.</li>
        <li>
          Un rapprochement entre une mesure et un dossier législatif indique que les deux portent
          sur le même objet. Il ne doit pas être présenté comme un vote pour ou contre la promesse,
          ni comme un jugement sur sa tenue.
        </li>
      </ul>
      <p className="mt-3">
        Trois jeux de données font exception. Poligraph les publie sur{" "}
        <a
          href={DATA_GOUV_ORGANIZATION_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          data.gouv.fr
        </a>{" "}
        sous licence ODbL 1.0 : la table de correspondance des identifiants d{"'"}élus, les scrutins
        de l{"'"}Assemblée nationale et du Sénat, et la composition des gouvernements. Ils sont
        réutilisables sans accord préalable, y compris à des fins commerciales, aux conditions de
        cette licence : mention de la source et partage à l{"'"}identique des bases dérivées. L{"'"}
        exception porte sur ces jeux tels qu{"'"}ils sont publiés sur data.gouv.fr, pas sur le reste
        de la base.
      </p>
      <p className="mt-3">
        Pour une demande d{"'"}accord :{" "}
        <a href="mailto:contact@poligraph.fr" className="underline">
          contact@poligraph.fr
        </a>
        .
        {linkToDocs && (
          <>
            {" "}
            Citation recommandée et accès aux données sur la{" "}
            <Link href={DATA_REUSE_TERMS_PATH} className="underline">
              documentation de l{"'"}API
            </Link>
            .
          </>
        )}
      </p>
    </div>
  );
}
