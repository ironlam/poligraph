import Link from "next/link";
import { ReportLink } from "@/components/feedback/ReportLink";
import { ArrowRight, ChevronDown } from "lucide-react";
import { DATA_SOURCE_URLS } from "@/config/labels";
import { CONSEIL_PAGE_MIN_POPULATION } from "@/config/conseil-municipal";
import { TERRITOIRES_SANS_COMMUNE } from "@/config/regions";
import { aUneMairie } from "@/config/territoires-agir";
import { PoliticianAvatar } from "@/components/politicians/PoliticianAvatar";
import {
  IntercommunaliteCard,
  intercommunaliteSources,
} from "@/components/territoires/IntercommunaliteCard";
import { CompositionConseil } from "@/components/territoires/CompositionConseil";
import { ConseilMembres } from "@/components/territoires/ConseilMembres";
import { Executif } from "@/components/territoires/Executif";
import { MaireRattachement } from "@/components/territoires/MaireRattachement";
import { DelegationSpecialeBlock } from "@/components/territoires/DelegationSpecialeBlock";
import { ElectionAnnuleeNotice } from "@/components/territoires/ElectionAnnuleeNotice";
import { LigneSource } from "@/components/territoires/LigneSource";
import { SectionCard } from "@/components/territoires/SectionCard";
import { PresidentielleAgregatNote } from "@/components/territoires/CommunePresidentielle";
import { ScrutinLine } from "@/components/territoires/CommuneElections";
import type { CommuneDossier, ParlementaireRef } from "@/lib/data/territoires";
import type { DelegationSpecialeVue, ElectionAnnuleeVue } from "@/lib/data/territoire-annulation";
import {
  deputeNoun,
  formatCirconscription,
  formatPopulation,
  maireSince,
} from "@/lib/territoires/commune-display";
import {
  communeScrutins,
  latestScrutinPerType,
  type CommuneScrutin,
} from "@/lib/territoires/commune-elections";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";
import { communeSources } from "@/lib/territoires/commune-sources";
import { compositionConseil } from "@/lib/territoires/composition-conseil";
import { rangsExecutif } from "@/lib/territoires/executif";
import { listeMaireVue } from "@/lib/territoires/maire-rattachement";
import { isIndexableTerritoireCommune } from "@/lib/seo/territoire-robots";
import { formatDate } from "@/lib/utils";
import {
  TERRITOIRES_DONNEES_PATH,
  territoireCommuneConseilPath,
  territoireCommuneDecisionsPath,
  territoireCommuneElectionsPath,
  territoireDepartementPath,
} from "@/lib/territoires/paths";
import { formatEffectiveDate, populationVintageLabel } from "@/lib/territoires/population-label";
import type { ChiffresSourceLigne } from "@/components/territoires/TerritoireChiffres";
import {
  LIEN,
  LIEN_BLOC,
  NOTE_AIDE,
  SECTION,
  SECTION_TITRE,
  SOUS_BLOC,
} from "@/components/territoires/classes";

/**
 * Sections of the Territoires commune page (#1052). Server components only: no map, no client
 * state. Every fact carries its source; every missing fact is said in words.
 */

const LINK = LIEN;
const TAP = "inline-flex min-h-11 items-center";
const RNE_URL = DATA_SOURCE_URLS.RNE;

export { SectionCard } from "@/components/territoires/SectionCard";

function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LINK}>
      {children}
      <span className="sr-only"> (nouvel onglet)</span>
    </a>
  );
}

/** Collapsed block: a full-width summary row, 44 px high, with a visible focus ring. */
export function Collapsible({ summary, children }: { summary: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-xl border">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        {summary}
        <ChevronDown
          className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </summary>
      <div className="border-t px-4 py-3">{children}</div>
    </details>
  );
}

// ─── Vos élus ────────────────────────────────────────────────────

function MaireBlock({
  maire,
  communeName,
  population,
  delegation,
}: {
  maire: CommuneDossier["maire"];
  communeName: string;
  population: number | null;
  delegation: DelegationSpecialeVue | null;
}) {
  // The delegation is only returned while no mayor took office after it: it takes precedence.
  if (delegation)
    return <DelegationSpecialeBlock delegation={delegation} communeName={communeName} />;

  if (maire.state === "ETABLI" && maire.person) {
    const since = maireSince(maire);
    const liste2026 = listeMaireVue(maire.liste2026, population);
    return (
      <div>
        <div className="flex gap-4">
          <PoliticianAvatar
            photoUrl={maire.person.photoUrl}
            blobPhotoUrl={null}
            fullName={maire.person.fullName}
            size="md"
            className="shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">Maire</p>
            <p className="font-display text-xl font-bold">
              <Link
                href={`/politiques/${maire.person.slug}`}
                prefetch={false}
                className={`${TAP} ${LINK}`}
              >
                {maire.person.fullName}
              </Link>
            </p>
            {since && <p className="mt-1 text-sm">En fonction depuis le {formatDate(since)}.</p>}
          </div>
        </div>
        {liste2026 && <MaireRattachement liste={liste2026} />}
      </div>
    );
  }

  if (maire.state === "NON_ETABLI") {
    return (
      <div className="rounded-xl border border-warning-border bg-warning p-4 text-warning-foreground">
        <p className="text-sm text-muted-foreground-strong">Maire</p>
        <p className="font-semibold">Le maire en fonction n{"'"}est pas établi dans Poligraph.</p>
        <p className="mt-1 text-sm">
          Les données enregistrées pour {communeName} ne permettent pas de désigner le titulaire
          avec certitude. Aucun nom n{"'"}est donc affiché.
        </p>
        <p className="mt-2 text-sm">
          <ExternalLink href={RNE_URL}>Répertoire national des élus (data.gouv.fr)</ExternalLink>
        </p>
      </div>
    );
  }

  return (
    <div className={SOUS_BLOC}>
      <p className="text-sm text-muted-foreground">Maire</p>
      <p className="font-semibold">
        Aucun maire en fonction n{"'"}est enregistré pour {communeName} dans Poligraph.
      </p>
      <p className="mt-2 text-sm">
        <ExternalLink href={RNE_URL}>Répertoire national des élus (data.gouv.fr)</ExternalLink>
      </p>
    </div>
  );
}

export function QuiDecideSection({
  dossier,
  annulation = null,
  delegation = null,
}: {
  dossier: CommuneDossier;
  /** Latest annulment of a municipal election of the commune (#1662). */
  annulation?: ElectionAnnuleeVue | null;
  /** Special delegation administering the commune, until a mayor is elected. */
  delegation?: DelegationSpecialeVue | null;
}) {
  const { maire, mairesSecteur, identity } = dossier;
  const sansCommune = TERRITOIRES_SANS_COMMUNE.has(identity.territoireHorsRegion?.code ?? "");
  const municipales = dossier.elections.municipales2026;
  const composition = municipales ? compositionConseil(municipales.listes) : null;
  // Same conditions as the conseil page itself, which answers 404 otherwise.
  const pageConseil =
    !sansCommune &&
    aUneMairie(identity.department.code) &&
    (dossier.population.value ?? 0) >= CONSEIL_PAGE_MIN_POPULATION;
  return (
    <SectionCard
      id="vos-elus"
      title="Vos élus"
      action={
        (pageConseil || dossier.decisionsPubliees > 0) && (
          <span className="flex flex-wrap gap-x-4">
            {pageConseil && (
              <Link
                href={territoireCommuneConseilPath(identity.inseeCode, identity.name)}
                prefetch={false}
                className={`${TAP} ${LINK} text-sm`}
              >
                Conseil municipal et séances
              </Link>
            )}
            {/* No link to the sub-page while it has nothing to show. */}
            {dossier.decisionsPubliees > 0 && (
              <Link
                href={territoireCommuneDecisionsPath(identity.inseeCode, identity.name)}
                prefetch={false}
                className={`${TAP} ${LINK} text-sm`}
              >
                Décisions
              </Link>
            )}
          </span>
        )
      }
    >
      {/* Former id of the section: links already shared keep landing on its title. */}
      <span id="qui-decide" className="block scroll-mt-52" />
      {annulation && <ElectionAnnuleeNotice annulation={annulation} className="mb-4" />}
      <MaireBlock
        maire={maire}
        communeName={identity.name}
        population={dossier.population.value}
        delegation={delegation}
      />

      {mairesSecteur.length > 0 && (
        <div className="mt-4">
          <Collapsible summary={`Maires d'arrondissement ou de secteur (${mairesSecteur.length})`}>
            <ul className="divide-y">
              {mairesSecteur.map((m) => (
                <li key={m.person.slug} className="py-2">
                  {m.sectorLabel && (
                    <span className="block text-xs text-muted-foreground">{m.sectorLabel}</span>
                  )}
                  <Link
                    href={`/politiques/${m.person.slug}`}
                    prefetch={false}
                    className={`${TAP} font-semibold ${LINK}`}
                  >
                    {m.person.fullName}
                  </Link>
                  {m.functionStart && (
                    <span className="block text-xs text-muted-foreground">
                      En fonction depuis le {formatDate(m.functionStart)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <LigneSource className="mt-2" sources={[mairesSecteur[0]!.source]} />
          </Collapsible>
        </div>
      )}

      {sansCommune && (
        <div className={`mt-4 ${SOUS_BLOC}`}>
          <p className="text-sm text-muted-foreground">Conseil municipal</p>
          <p className="font-semibold">Pas de conseil municipal</p>
          <p className="mt-1 text-sm">
            {identity.territoireHorsRegion?.name} : {identity.territoireHorsRegion?.statut}. Ce
            territoire figure au code officiel géographique sans être une commune au sens usuel.
          </p>
        </div>
      )}

      {!sansCommune && delegation && (
        <div className={`mt-4 ${SOUS_BLOC}`}>
          <p className="text-sm text-muted-foreground">Conseil municipal</p>
          <p className="font-semibold">Aucun conseil municipal en fonction</p>
          <p className="mt-1 text-sm">
            Le conseil issu de l{"'"}élection précédente ne siège plus : la délégation spéciale
            administre la commune jusqu{"'"}à l{"'"}élection d{"'"}un nouveau conseil. Ses anciens
            membres ne sont donc pas listés ici.
          </p>
        </div>
      )}

      {!sansCommune && !delegation && (
        <div className={`mt-4 ${SOUS_BLOC}`}>
          <p className="text-sm text-muted-foreground">Conseil municipal</p>
          {composition && municipales && (
            <div className="mb-4 mt-1 border-b pb-4">
              <CompositionConseil composition={composition} />
            </div>
          )}
          {dossier.conseilMunicipal.state === "DISPONIBLE" ? (
            <div className="mt-1 flex flex-col gap-4">
              {/* Detailed executive on indexable communes only (D25): elsewhere the register
                  list stays as it is. */}
              {isIndexableTerritoireCommune({
                population: dossier.population.value,
                maireEtabli: maire.state === "ETABLI",
              }) && (
                <Executif
                  titre="Adjointes et adjoints au maire"
                  rangs={rangsExecutif(dossier.conseilMunicipal.membres)}
                  replie
                />
              )}
              <ConseilMembres conseil={dossier.conseilMunicipal} groupLabel="" />
            </div>
          ) : (
            <>
              <p className="font-semibold">Composition actuelle non établie</p>
              <p className="mt-1 text-sm">
                Poligraph ne dispose pas de la liste à jour des conseillers municipaux. Les
                résultats de mars 2026 ne la remplacent pas : des élus ont pu démissionner ou être
                remplacés depuis.
              </p>
            </>
          )}
        </div>
      )}

      {dossier.intercommunalite && (
        <div className="mt-4">
          <IntercommunaliteCard dossier={dossier} />
        </div>
      )}

      {identity.collectivitesParticulieres.length > 0 && (
        <div className="mt-4 space-y-3">
          {identity.collectivitesParticulieres.map((c) => (
            <div key={c.id} className="rounded-xl border bg-muted/40 p-4">
              <p className="text-sm text-muted-foreground">Statut particulier</p>
              <p className="font-semibold">{c.collectivite}</p>
              <p className="mt-1 text-sm">{c.note}</p>
              <LigneSource className="mt-2" sources={[c.source]} />
            </div>
          ))}
        </div>
      )}

      {/* One source line for the block: the dated detail is in « Sources de cette page ». */}
      <LigneSource
        className="mt-4"
        sources={[
          maire.state === "ETABLI" ? maire.source : null,
          composition ? municipales?.source : null,
          dossier.conseilMunicipal.state === "DISPONIBLE" ? dossier.conseilMunicipal.source : null,
          ...(dossier.intercommunalite ? intercommunaliteSources(dossier.intercommunalite) : []),
        ]}
      />
    </SectionCard>
  );
}

// ─── Au Parlement ───────────────────────────────────────────────

const MON_DEPUTE = (
  <Link href="/mon-depute" prefetch={false} className={LINK}>
    Mon député
  </Link>
);

function DeputeCard({
  depute,
  circo,
  reserve,
}: {
  depute: ParlementaireRef;
  circo: number;
  reserve: boolean;
}) {
  const noun = deputeNoun(depute.civility);
  return (
    <div className={SOUS_BLOC}>
      <p className="text-sm text-muted-foreground">
        {formatCirconscription(circo)}, enregistrée pour la commune
      </p>
      {reserve && (
        <p className="mt-1 text-sm">
          Rien n{"'"}établit que la commune relève de cette seule circonscription : selon votre
          adresse, une autre peut s{"'"}appliquer. Vérifiez avec {MON_DEPUTE}.
        </p>
      )}
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p>
          <Link
            href={`/politiques/${depute.slug}`}
            prefetch={false}
            className={`${TAP} font-display text-lg font-bold ${LINK}`}
          >
            {depute.fullName}
          </Link>
          <span className="text-sm text-muted-foreground">
            {noun ? ` · ${noun} de cette circonscription` : " · Assemblée nationale"}
          </span>
        </p>
        <Link
          href={`/politiques/${depute.slug}/votes`}
          prefetch={false}
          className={`${TAP} text-sm ${LINK}`}
        >
          Votes et activité
        </Link>
      </div>
      <LigneSource className="mt-2" sources={[depute.source]} />
    </div>
  );
}

export function ParlementSection({ dossier }: { dossier: CommuneDossier }) {
  const { deputes } = dossier.parlement;
  const { department } = dossier.identity;
  const circo = deputes.circonscriptionEnregistree;
  const depute = deputes.state === "DISPONIBLE" ? deputes.deputes[0] : undefined;
  // Named with an explicit reservation when the base does not establish the commune's deputy.
  const recorded =
    !depute && deputes.deputesCirconscriptionEnregistree.length === 1
      ? deputes.deputesCirconscriptionEnregistree[0]
      : undefined;

  return (
    <SectionCard id="parlement" title="Au Parlement">
      {deputes.couvertureCirconscriptions === "PLUSIEURS" ? (
        <p className="text-sm">
          Plusieurs circonscriptions législatives couvrent {dossier.identity.name} : la vôtre dépend
          de l{"'"}adresse. Pour la trouver, utilisez {MON_DEPUTE}.
        </p>
      ) : depute && circo != null ? (
        <>
          <DeputeCard depute={depute} circo={circo} reserve={false} />
          <p className={`mt-3 ${NOTE_AIDE}`}>
            Selon votre adresse, une autre circonscription peut s{"'"}appliquer : vérifiez avec{" "}
            {MON_DEPUTE}.
          </p>
        </>
      ) : recorded && circo != null ? (
        <DeputeCard depute={recorded} circo={circo} reserve />
      ) : circo != null ? (
        <p className="text-sm">
          La commune est enregistrée dans la {formatCirconscription(circo)}, mais la personne qui y
          siège n{"'"}est pas établie dans Poligraph. Vérifiez avec {MON_DEPUTE}.
        </p>
      ) : (
        <p className="text-sm">
          Aucune circonscription législative n{"'"}est enregistrée pour cette commune. Vérifiez avec{" "}
          {MON_DEPUTE}.
        </p>
      )}

      {department.slug && department.name && (
        <p className="mt-3 text-sm">
          <Link
            href={territoireDepartementPath(department.slug)}
            prefetch={false}
            className={LIEN_BLOC}
          >
            {department.name} ({department.code}) : sénateurs et députés
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </p>
      )}
    </SectionCard>
  );
}

// ─── Élections ──────────────────────────────────────────────────

/** Six types of ballot, one line each. */
const ELECTION_MAX_LINES = 6;

export function ElectionsSection({
  dossier,
  scrutins,
  annulation = null,
  children,
}: {
  dossier: CommuneDossier;
  /** Latest annulment of a municipal election of the commune (#1662). */
  annulation?: ElectionAnnuleeVue | null;
  /** Every scrutin of the commune, history included. Falls back on what the dossier carries. */
  scrutins?: CommuneScrutin[];
  /** Rendered last inside the section (presidential presentations, when the commune has some). */
  children?: React.ReactNode;
}) {
  const { municipales2026: block, presidentielles } = dossier.elections;
  const { agregatTerritoire } = presidentielles;
  const code = dossier.identity.inseeCode;
  const all = scrutins ?? communeScrutins(dossier.elections, code, [], dossier.scrutinsAgreges);
  // One folded line per type, so the section never grows with the years (kit spec).
  const lines = latestScrutinPerType(all).slice(0, ELECTION_MAX_LINES);

  return (
    <SectionCard
      id="elections"
      title="Élections"
      action={
        all.length > 0 && (
          <Link
            href={territoireCommuneElectionsPath(code, dossier.identity.name)}
            prefetch={false}
            className={`${TAP} ${LINK} text-sm`}
          >
            {`Tous les scrutins (${all.length})`}
          </Link>
        )
      }
    >
      {annulation && <ElectionAnnuleeNotice annulation={annulation} className="mb-4" />}
      {lines.length > 0 && (
        <ul className="space-y-2">
          {lines.map((scrutin) => (
            <li key={scrutin.slug}>
              <ScrutinLine scrutin={scrutin} />
            </li>
          ))}
        </ul>
      )}
      {(!block || block.state === "ABSENT") && (
        <p className="mt-3 text-sm">
          Aucun résultat des municipales 2026 n{"'"}est enregistré pour cette commune.
        </p>
      )}
      {block?.state === "NON_ETABLI" && (
        <p className="mt-3 text-sm">
          Des candidatures aux municipales 2026 sont enregistrées pour cette commune, mais pas les
          résultats par liste.{" "}
          <Link
            href={`/elections/municipales-2026/communes/${code}`}
            prefetch={false}
            className={LINK}
          >
            Voir les candidatures
          </Link>
        </p>
      )}
      {agregatTerritoire && (
        <div className="mt-4">
          <PresidentielleAgregatNote agregat={agregatTerritoire} />
        </div>
      )}

      {/* A territory published as one aggregate gets no promise of commune results. */}
      {!agregatTerritoire &&
        !presidentielles.blocks.some((p) => p.electionSlug === PRESIDENTIELLE_2027_SLUG) &&
        !TERRITOIRES_SANS_COMMUNE.has(dossier.identity.territoireHorsRegion?.code ?? "") && (
          <div className="mt-4 rounded-xl border border-dashed border-primary/30 bg-teinte p-4 text-sm">
            <strong>Présidentielle 2027 :</strong> les résultats de la commune apparaîtront ici
            après leur publication officielle.
          </div>
        )}
      {children}
    </SectionCard>
  );
}

// ─── Colonne latérale ───────────────────────────────────────────

function SideCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={SECTION}>
      <h2 className={`mb-3 ${SECTION_TITRE}`}>{title}</h2>
      {children}
    </section>
  );
}

function ReutiliserContent({ code }: { code: string }) {
  return (
    <>
      <p className="text-sm">
        Les faits de cette page au format JSON, avec les mêmes réserves. L{"'"}historique des
        municipales 2014 et 2020 n{"'"}y figure pas.
      </p>
      <p className="mt-2 text-sm">
        <a href={`/api/v1/territoires/communes/${code}`} className={LIEN_BLOC}>
          Données de la commune (API v1, JSON)
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </a>
      </p>
      <p className="text-sm">
        <Link href="/docs/api" prefetch={false} className={LIEN_BLOC}>
          Documentation de l{"'"}API
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Link>
      </p>
      <p className="text-sm">
        <Link href={TERRITOIRES_DONNEES_PATH} prefetch={false} className={LIEN_BLOC}>
          Fichiers CSV et licences
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Link>
      </p>
      <p className="mt-1 text-xs text-muted-foreground">Identifiant : code INSEE {code}</p>
    </>
  );
}

function ErreurContent() {
  return (
    <>
      <p className="text-sm">Toute personne citée peut demander une correction.</p>
      <ReportLink className="mt-3 flex min-h-11 items-center justify-center rounded-lg border px-4 text-sm font-semibold hover:bg-muted" />
      <p className="mt-1 text-sm">
        <Link href="/methodologie" prefetch={false} className={LIEN_BLOC}>
          Sources et méthode
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Link>
      </p>
    </>
  );
}

export function CommuneSidebar({
  dossier,
  chiffresSources = [],
}: {
  dossier: CommuneDossier;
  /** Rows of « Le territoire en chiffres », when the page shows that block. */
  chiffresSources?: ChiffresSourceLigne[];
}) {
  const { population, identity, surface } = dossier;
  return (
    <aside id="sources" aria-label="Sources et réutilisation" className="scroll-mt-32 space-y-4">
      {/* The dated detail of every fact of the page, one source line per block elsewhere. */}
      <Collapsible summary="Sources de cette page">
        <ul className="space-y-3 text-sm">
          {communeSources(dossier).map((ligne) => (
            <li key={ligne.label}>
              <span className="font-semibold">{ligne.label}</span> : {ligne.etat}
              <LigneSource className="mt-1" sources={[ligne.source]} />
            </li>
          ))}
          {chiffresSources.map(({ label, row }) => (
            <li key={label}>
              <span className="font-semibold">{label}</span> : période du{" "}
              {formatEffectiveDate(row.periodStart)} au {formatEffectiveDate(row.periodEnd)},
              importé le {formatDate(row.source.importedAt)},{" "}
              <ExternalLink href={row.source.licenceUrl}>{row.source.licenceName}</ExternalLink>
              <LigneSource
                className="mt-1"
                sources={[{ label: row.source.producer, url: row.source.resourceUrl }]}
              />
            </li>
          ))}
        </ul>
      </Collapsible>
      {/* Population is already the first fact of the banner: on a phone it is not repeated. */}
      <div className="hidden md:block">
        <SideCard title="Quelques repères">
          <p className="text-sm text-muted-foreground">Population</p>
          <p className="font-display text-xl font-bold">
            {population.value != null ? formatPopulation(population.value) : "Non disponible"}
          </p>
          {population.vintage && (
            <p className="text-xs">{populationVintageLabel(population.vintage)}</p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            {population.source.url ? (
              <ExternalLink href={population.source.url}>{population.source.label}</ExternalLink>
            ) : (
              population.source.label
            )}
            {population.importedAt && (
              <>
                , {population.vintage ? "vérifiée" : "importée"} le{" "}
                {formatDate(population.importedAt)}
              </>
            )}
          </p>
          {surface.hectares != null && (
            <>
              <p className="mt-4 text-sm text-muted-foreground">Superficie</p>
              <p className="font-display text-xl font-bold">
                {(surface.hectares / 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} km²
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {surface.source.url ? (
                  <ExternalLink href={surface.source.url}>{surface.source.label}</ExternalLink>
                ) : (
                  surface.source.label
                )}
              </p>
            </>
          )}
        </SideCard>
      </div>

      <div className="hidden md:block">
        <SideCard title="Réutiliser ces données">
          <ReutiliserContent code={identity.inseeCode} />
        </SideCard>
      </div>
      <div className="md:hidden">
        <Collapsible summary="Réutiliser ces données">
          <ReutiliserContent code={identity.inseeCode} />
        </Collapsible>
      </div>

      <SideCard title="Une erreur ?">
        <ErreurContent />
      </SideCard>
    </aside>
  );
}
