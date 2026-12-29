import type { DelegationSpecialeVue } from "@/lib/data/territoire-annulation";
import { formatDate } from "@/lib/utils";

/**
 * Who administers a commune run by a special delegation (art. L. 2121-35 to L. 2121-39 of the
 * general code of local authorities), in place of the mayor. Its president fills the functions of
 * mayor without having been elected: named as president, never as mayor, and with no profile link.
 */
export function DelegationSpecialeBlock({
  delegation,
  communeName,
}: {
  delegation: DelegationSpecialeVue;
  communeName: string;
}) {
  const { source } = delegation;
  return (
    <div className="rounded-xl border border-warning-border bg-warning p-4 text-sm text-warning-foreground">
      <p className="text-muted-foreground-strong">Maire</p>
      <p className="text-base font-semibold">Aucun maire élu n{"'"}est en fonction.</p>
      <p className="mt-1">
        Depuis le {formatDate(delegation.depuis)}, une délégation spéciale nommée par le préfet
        administre {communeName}, jusqu{"'"}à l{"'"}élection d{"'"}un nouveau conseil municipal.
        Elle ne traite que les affaires courantes et urgentes.
      </p>
      {delegation.president && (
        <p className="mt-1">
          Présidence de la délégation : {delegation.president}. Cette personne remplit les fonctions
          de maire sans avoir été élue maire.
        </p>
      )}
      {delegation.partielle && (
        <p className="mt-1">Élection partielle : {formatDate(delegation.partielle)}.</p>
      )}
      <p className="mt-2">
        Source :{" "}
        {source.url ? (
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-medium underline underline-offset-2"
          >
            {source.label}
            <span className="sr-only"> (nouvel onglet)</span>
          </a>
        ) : (
          source.label
        )}
      </p>
    </div>
  );
}
