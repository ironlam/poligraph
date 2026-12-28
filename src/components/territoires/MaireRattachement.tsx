import {
  BLOCS_AXE,
  BLOC_LABELS,
  NUANCES_2026_SOURCES,
  type BlocClivage,
} from "@/config/nuances-municipales-2026";
import type { ListeMaireVue } from "@/lib/territoires/maire-rattachement";
import { LIEN } from "@/components/territoires/classes";

/** One token per bloc on the scale (globals.css): usual press hues, lighter in dark mode. */
const BLOC_FOND: Record<(typeof BLOCS_AXE)[number], string> = {
  EXG: "bg-[var(--bloc-exg)]",
  GAU: "bg-[var(--bloc-gau)]",
  CENT: "bg-[var(--bloc-cent)]",
  DTE: "bg-[var(--bloc-dte)]",
  EXD: "bg-[var(--bloc-exd)]",
};

/**
 * Five steps from « extrême gauche » to « extrême droite », the bloc of the list filled, the
 * others faded. The bloc is named in the sentence above and in bold under its step: the colour
 * repeats it and never carries it alone.
 */
function ReglettesBlocs({ bloc }: { bloc: BlocClivage }) {
  return (
    <div aria-hidden="true" className="mt-2">
      <div className="grid grid-cols-5 gap-0.5">
        {BLOCS_AXE.map((b) => (
          <span
            key={b}
            className={`h-3 rounded-sm ${BLOC_FOND[b]} ${b === bloc ? "" : "opacity-25"}`}
          />
        ))}
      </div>
      <div className="mt-1 grid grid-cols-5 gap-0.5 text-center text-[0.68rem] leading-tight text-muted-foreground">
        {BLOCS_AXE.map((b) => (
          <span key={b} className={b === bloc ? "font-bold text-foreground" : ""}>
            {BLOC_LABELS[b]}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * The mayor's 2026 list, with the nuance the ministry attributed to it. Speaks of a list and of a
 * classification by the State, never of the opinions or the party of the person.
 */
export function MaireRattachement({ liste }: { liste: ListeMaireVue }) {
  return (
    <section aria-label="Liste élue en 2026" className="mt-3 rounded-xl border p-3">
      <p className="text-xs text-muted-foreground">Liste élue en 2026</p>
      <p className="break-words text-sm font-semibold">
        {liste.enTete ? "En tête de " : "Sur la liste "}« {liste.listName} »
      </p>

      {liste.nuance && (
        <>
          <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
            <span className="font-display text-lg font-bold">{liste.nuance.libelle}</span>
            <span className="rounded border px-1.5 text-xs text-muted-foreground">
              <span className="sr-only">code </span>
              {liste.nuance.code}
            </span>
          </p>
          {liste.nuance.surAxe ? (
            <>
              <p className="sr-only">Bloc : {BLOC_LABELS[liste.nuance.bloc]}.</p>
              <ReglettesBlocs bloc={liste.nuance.bloc} />
            </>
          ) : (
            <p className="mt-1 inline-block rounded-full border border-dashed px-2.5 py-0.5 text-xs">
              Bloc « divers » : hors de l{"'"}axe gauche-droite
            </p>
          )}
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Nuance et bloc attribués à la liste par le ministère de l{"'"}Intérieur : ils ne sont
            pas choisis par les candidats et ne disent pas leur appartenance à un parti.{" "}
            <a
              href={NUANCES_2026_SOURCES.referentiel.url}
              target="_blank"
              rel="noopener noreferrer"
              className={LIEN}
            >
              Grille des nuances
              <span className="sr-only"> (ministère de l{"'"}Intérieur, nouvel onglet)</span>
            </a>
          </p>
        </>
      )}

      {liste.sousSeuil && (
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          L{"'"}État n{"'"}attribue de nuance qu{"'"}aux listes des communes de 3 500 habitants et
          plus, et des chefs-lieux d{"'"}arrondissement.
        </p>
      )}
    </section>
  );
}
