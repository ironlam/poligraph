import { ChevronDown } from "lucide-react";
import {
  AGIR_AVERTISSEMENT,
  AGIR_VERIFIE_LE,
  AGIR_VOIES_DEPARTEMENT,
  AGIR_VOIES_REGION,
  aUneMairie,
  siegeTribunalAdministratif,
  TRIBUNAL_SOURCES,
  voiesAgir,
  type AgirCoordonnees,
  type AgirLien,
} from "@/config/territoires-agir";
import type { CoordonneesTerritoire } from "@/lib/data/territoire-coordonnees";
import { adresseEnLigne, ANNUAIRE_HOTE, lignesHoraires } from "@/lib/territoires/coordonnees";
import { SectionCard } from "@/components/territoires/CommuneSections";
import { formatDateFrUTC } from "@/lib/utils";
import { NOTE_AIDE } from "@/components/territoires/classes";

function Liens({ liens }: { liens: readonly AgirLien[] }) {
  return (
    <ul className="mt-1 text-sm">
      {liens.map((lien) => (
        <li key={lien.url}>
          <a
            href={lien.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center underline underline-offset-2 hover:text-primary"
          >
            {lien.label}
            <span className="sr-only"> (nouvel onglet)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

const LIEN = "underline underline-offset-2 hover:text-primary";

/**
 * The part of the official sheet a way calls for, as the directory gives it: nothing is added,
 * and a detail the sheet does not hold has no line. Null when the part is empty.
 */
function detailsCoordonnees(fiche: CoordonneesTerritoire["fiche"], partie: AgirCoordonnees) {
  const toutes = partie === "toutes";
  // Mail goes to the postal address when the sheet gives one of its own.
  const adresse = partie === "courrier" ? (fiche.adressePostale ?? fiche.adresse) : fiche.adresse;
  const lignes: Array<[label: string, valeur: React.ReactNode]> = [];
  // Under the sessions of the council the address is named as what it is, the town hall, and not
  // as the place of a session.
  const titre = { siege: "Mairie", courrier: "Écrire", toutes: "Adresse" }[partie];
  if (adresse) lignes.push([titre, adresseEnLigne(adresse)]);
  if (toutes && fiche.telephone) {
    const numero = fiche.telephone.replace(/[^\d+]/g, "");
    lignes.push([
      "Téléphone",
      numero.length >= 4 ? (
        <a href={`tel:${numero}`} className={LIEN}>
          {fiche.telephone}
        </a>
      ) : (
        fiche.telephone
      ),
    ]);
  }
  if (partie !== "siege" && fiche.courriel) {
    lignes.push([
      "Courriel",
      <a key="courriel" href={`mailto:${fiche.courriel}`} className={LIEN}>
        {fiche.courriel}
      </a>,
    ]);
  }
  if (partie !== "courrier" && fiche.siteWeb) {
    lignes.push([
      "Site",
      <a key="site" href={fiche.siteWeb} target="_blank" rel="noopener noreferrer" className={LIEN}>
        {new URL(fiche.siteWeb).hostname.replace(/^www\./, "")}
        <span className="sr-only"> (nouvel onglet)</span>
      </a>,
    ]);
  }
  if (toutes && fiche.horaires.length > 0) {
    lignes.push([
      "Horaires",
      <ul key="horaires">
        {lignesHoraires(fiche.horaires).map((ligne) => (
          <li key={ligne}>{ligne}</li>
        ))}
      </ul>,
    ]);
  }
  if (toutes && fiche.horairesNote) lignes.push(["Précision", fiche.horairesNote]);
  if (lignes.length === 0) return null;
  return (
    <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
      {lignes.map(([label, valeur]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 break-words">{valeur}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * « Agir »: the ways open to any inhabitant, in fixed text, each with its official source. The
 * only fact proper to the territory is the seat of its administrative court. Each way is one
 * folded line, its text and sources inside. When the Annuaire de l'administration holds a sheet
 * for the territory, the ways that need them show its contact details, with the sheet as their
 * source and the day the directory last changed it. Without a sheet, each way keeps its general
 * text. The block informs; it gives no advice on a
 * particular case and says so.
 */
export function Agir(
  props: {
    coordonnees?: CoordonneesTerritoire | null;
    /** Ids of the ways to show, in their own order; all of them when absent. */
    seulement?: readonly string[];
    /** Title of the section; « Agir » when absent. */
    titre?: string;
  } & (
    | { niveau?: "commune"; departmentCode: string }
    | { niveau: "departement"; departmentCode: string }
    | { niveau: "region" }
  )
) {
  const { coordonnees } = props;
  const niveau = props.niveau ?? "commune";
  const departmentCode = "departmentCode" in props ? props.departmentCode : null;
  // Without a commune there is neither a municipal council nor a town hall to write to.
  if (niveau === "commune" && !aUneMairie(departmentCode!)) return null;
  const toutes =
    niveau === "region"
      ? AGIR_VOIES_REGION
      : niveau === "departement"
        ? AGIR_VOIES_DEPARTEMENT
        : voiesAgir(departmentCode!);
  const voies = props.seulement
    ? toutes.filter((voie) => props.seulement!.includes(voie.id))
    : toutes;
  if (voies.length === 0) return null;
  // A commune and a departmental council sit in their department. The seat of a regional council
  // is not recorded here, so no court is named for a region.
  const siege = departmentCode ? siegeTribunalAdministratif(departmentCode) : null;
  const auteur = niveau === "departement" ? "du département" : "de la commune";
  return (
    <SectionCard id="agir" title={props.titre ?? "Agir"}>
      {/* One folded line per way: its title, and the fact proper to the territory when it has one. */}
      <ul className="divide-y divide-border border-y">
        {voies.map((voie) => {
          const tribunal = voie.id === "contester" ? siege : null;
          const details =
            coordonnees && voie.coordonnees
              ? detailsCoordonnees(coordonnees.fiche, voie.coordonnees)
              : null;
          // The sheet of the territory takes the place of the front page of the directory.
          const liens = details
            ? [
                ...voie.liens.filter((lien) => new URL(lien.url).hostname !== ANNUAIRE_HOTE),
                {
                  label: `Annuaire de l'administration, fiche modifiée le ${formatDateFrUTC(coordonnees!.modifieLe)}`,
                  url: coordonnees!.fiche.ficheUrl,
                },
              ]
            : voie.liens;
          return (
            <li key={voie.id}>
              <details className="group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                    <h3 className="font-semibold">{voie.titre}</h3>
                    {tribunal && (
                      <span className="text-sm text-muted-foreground">
                        tribunal administratif siégeant à {tribunal}
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                </summary>
                <div className="pb-3">
                  <p className="text-sm">{voie.texte}</p>
                  {tribunal && (
                    <p className="mt-2 text-sm">
                      Pour une décision {auteur}, le tribunal administratif compétent est en
                      principe celui qui siège à <strong>{tribunal}</strong>.
                    </p>
                  )}
                  {details}
                  <Liens liens={tribunal ? [...liens, ...TRIBUNAL_SOURCES] : liens} />
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      <p className={`mt-3 border-l-2 border-primary/20 pl-2 ${NOTE_AIDE}`}>
        {AGIR_AVERTISSEMENT} Vérifié le {formatDateFrUTC(AGIR_VERIFIE_LE)}.
      </p>
    </SectionCard>
  );
}
