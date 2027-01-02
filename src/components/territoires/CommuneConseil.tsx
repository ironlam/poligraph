import Link from "next/link";
import { ExternalLink as ExternalIcon } from "lucide-react";
import {
  CONSEIL_DOCUMENT_LABELS,
  CONSEIL_OBLIGATIONS,
  CONSEIL_OBLIGATIONS_VERIFIE_LE,
} from "@/config/conseil-municipal";
import { Agir } from "@/components/territoires/Agir";
import { Collapsible } from "@/components/territoires/CommuneSections";
import { ConseilMembres } from "@/components/territoires/ConseilMembres";
import { Executif } from "@/components/territoires/Executif";
import { LigneSource } from "@/components/territoires/LigneSource";
import { SectionCard } from "@/components/territoires/SectionCard";
import { LIEN, LIEN_BLOC, NOTE_AIDE, SOUS_BLOC } from "@/components/territoires/classes";
import type { ConseilBlock } from "@/lib/data/territoires";
import type { SeancesConseil } from "@/lib/data/territoire-conseil";
import type { CoordonneesTerritoire } from "@/lib/data/territoire-coordonnees";
import { rangsExecutif } from "@/lib/territoires/executif";
import {
  signalerConseilPath,
  territoireCommuneDecisionsPath,
  territoireCommunePath,
} from "@/lib/territoires/paths";
import { formatDateFrUTC } from "@/lib/utils";

/**
 * Page « conseil municipal » of a commune. The sessions come first: they are what the page holds
 * that the commune page does not. Each document is an official link reported by a visitor and
 * reviewed before publication; Poligraph writes nothing about what was said or decided.
 */

export interface CommuneConseilProps {
  commune: { inseeCode: string; name: string; departmentCode: string };
  seances: SeancesConseil;
  conseil: ConseilBlock;
  coordonnees: CoordonneesTerritoire | null;
  /** The obligations of L. 2121-15 and L. 2121-25 are stated only where the common regime applies. */
  regimeCommun: boolean;
  decisionsPubliees: number;
  /** Today, ISO: a session after it is announced by its agenda, not held. */
  aujourdhui: string;
}

function BoutonSignaler({ inseeCode }: { inseeCode: string }) {
  return (
    <Link
      href={signalerConseilPath(inseeCode)}
      prefetch={false}
      rel="nofollow"
      className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      Signaler un document de séance
    </Link>
  );
}

function Seances({
  commune,
  seances,
  aujourdhui,
  regimeCommun,
}: Pick<CommuneConseilProps, "commune" | "seances" | "aujourdhui" | "regimeCommun">) {
  return (
    <SectionCard id="seances" title="Séances du conseil">
      {seances.seances.length === 0 ? (
        <div className={SOUS_BLOC}>
          <p className="font-semibold">Aucune séance signalée pour le moment.</p>
          <p className="mt-1 text-sm">
            Ordre du jour, procès-verbal trouvé sur le site de la commune ? Indiquez-nous le lien.
          </p>
        </div>
      ) : (
        <ol className="divide-y border-y">
          {seances.seances.map((seance) => (
            <li key={seance.date} className="py-3">
              <h3 className="font-semibold">
                {seance.date > aujourdhui ? "Séance prévue le " : "Séance du "}
                <time dateTime={seance.date}>{formatDateFrUTC(seance.date)}</time>
              </h3>
              <ul className="mt-1 flex flex-col gap-x-6 sm:flex-row sm:flex-wrap">
                {seance.documents.map((doc) => (
                  <li key={doc.id}>
                    <a
                      href={doc.url}
                      target="_blank"
                      rel="nofollow ugc noopener noreferrer"
                      className={`inline-flex min-h-11 items-center gap-1.5 ${LIEN}`}
                    >
                      {CONSEIL_DOCUMENT_LABELS[doc.document]}
                      <span className="text-sm text-muted-foreground">({doc.hote})</span>
                      <ExternalIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="sr-only"> (nouvel onglet)</span>
                    </a>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
      {seances.tronque && (
        <p className={`mt-3 ${NOTE_AIDE}`}>
          Seules les séances les plus récentes sont affichées. Les plus anciennes restent
          consultables sur le site de la commune.
        </p>
      )}
      <div className="mt-4">
        <BoutonSignaler inseeCode={commune.inseeCode} />
      </div>
      {/* One line of provenance; the law and the method stay folded (screens before the data). */}
      <p className={`mt-3 ${NOTE_AIDE}`}>
        Liens signalés par des visiteurs et vérifiés avant publication. Poligraph ne résume pas les
        documents.
      </p>
      {regimeCommun && (
        <div className="mt-4">
          <Obligations />
        </div>
      )}
    </SectionCard>
  );
}

/** What L. 2121-15 and L. 2121-25 require, folded under the sessions: read on demand. */
function Obligations() {
  return (
    <Collapsible summary="Ce que la commune doit publier">
      <ul className="space-y-3">
        {CONSEIL_OBLIGATIONS.map((o) => (
          <li key={o.url}>
            <p className="text-sm">{o.texte}</p>
            <a
              href={o.url}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex min-h-11 items-center text-sm ${LIEN}`}
            >
              {o.label}
              <span className="sr-only"> (nouvel onglet)</span>
            </a>
          </li>
        ))}
      </ul>
      <p className={`mt-2 ${NOTE_AIDE}`}>
        Textes lus sur Légifrance le {formatDateFrUTC(CONSEIL_OBLIGATIONS_VERIFIE_LE)}. Information
        générale, qui ne remplace pas un conseil juridique.
      </p>
    </Collapsible>
  );
}

function Composition({ commune, conseil }: Pick<CommuneConseilProps, "commune" | "conseil">) {
  return (
    <SectionCard id="composition" title="Les élus du conseil">
      {conseil.state === "DISPONIBLE" ? (
        <div className="flex flex-col gap-4">
          <Executif titre="Adjointes et adjoints au maire" rangs={rangsExecutif(conseil.membres)} />
          <ConseilMembres conseil={conseil} groupLabel="" />
          <LigneSource sources={[conseil.source]} />
        </div>
      ) : (
        <p className="text-sm">
          Poligraph ne dispose pas de la liste à jour des conseillers municipaux.{" "}
          <Link
            href={`${territoireCommunePath(commune.inseeCode, commune.name)}#vos-elus`}
            prefetch={false}
            className={LIEN}
          >
            Voir les élus connus sur la page de la commune
          </Link>
          .
        </p>
      )}
    </SectionCard>
  );
}

export function CommuneConseilSections(props: CommuneConseilProps) {
  const { commune, coordonnees, regimeCommun, decisionsPubliees } = props;
  const siteWeb = coordonnees?.fiche.siteWeb ?? null;
  return (
    <div className="flex flex-col gap-6">
      <Seances
        commune={commune}
        seances={props.seances}
        aujourdhui={props.aujourdhui}
        regimeCommun={regimeCommun}
      />

      {(siteWeb || decisionsPubliees > 0) && (
        <nav aria-label="Aller plus loin" className="flex flex-wrap gap-x-6">
          {siteWeb && (
            <a href={siteWeb} target="_blank" rel="noopener noreferrer" className={LIEN_BLOC}>
              Site officiel de la commune
              <ExternalIcon className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only"> (nouvel onglet)</span>
            </a>
          )}
          {decisionsPubliees > 0 && (
            <Link
              href={territoireCommuneDecisionsPath(commune.inseeCode, commune.name)}
              prefetch={false}
              className={LIEN_BLOC}
            >
              Décisions du conseil référencées
            </Link>
          )}
        </nav>
      )}

      <Agir
        departmentCode={commune.departmentCode}
        coordonnees={coordonnees}
        seulement={["assister", "documents"]}
        titre="Assister et consulter"
      />

      <Composition commune={commune} conseil={props.conseil} />
    </div>
  );
}
