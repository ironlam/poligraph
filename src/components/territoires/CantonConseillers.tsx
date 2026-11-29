import Link from "next/link";
import { SectionCard } from "@/components/territoires/CommuneSections";
import { LigneSource } from "@/components/territoires/LigneSource";
import { LIEN_BLOC, SOUS_BLOC } from "@/components/territoires/classes";
import type { CantonConseiller } from "@/lib/data/territoire-canton";
import { formatDate } from "@/lib/utils";

const RNE_SOURCE = {
  label: "Répertoire national des élus, ministère de l'Intérieur",
  url: "https://www.data.gouv.fr/datasets/repertoire-national-des-elus-1",
};

/** The register codes the sex of each line: the noun follows it, as on an official notice. */
function titre(m: CantonConseiller): string {
  if (m.gender === "F") return "Conseillère départementale";
  if (m.gender === "M") return "Conseiller départemental";
  return "Membre du conseil départemental";
}

/** Only the rank is kept from the label, whose masculine wording is not repeated (executif.ts). */
function fonction(rang: number | null): string | null {
  if (rang === null) return null;
  if (rang === 0) return "Présidence du conseil départemental";
  return `${rang}${rang === 1 ? "re" : "e"} vice-présidence du conseil départemental`;
}

const NOMBRES = ["aucun", "un", "deux", "trois", "quatre", "cinq"];

/**
 * The councillors the national register lists for a canton today. Read from the register, never
 * deduced from the 2021 results: a seat may have changed hands since. No link to a profile (D22).
 */
export function CantonConseillers({
  conseillers,
  registerDate,
  departement,
}: {
  conseillers: CantonConseiller[];
  registerDate: string | null;
  departement: { name: string; href: string } | null;
}) {
  const n = conseillers.length;
  return (
    <SectionCard id="binome" title="Le binôme en fonction">
      {n === 0 ? (
        <p className="text-sm">
          Aucun conseiller départemental de ce canton ne figure dans le répertoire national des
          élus.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {conseillers.map((m) => (
            <li key={`${m.lastName}-${m.firstName}`} className={`${SOUS_BLOC} flex flex-col`}>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {titre(m)}
              </p>
              <p className="mt-1 font-display text-lg font-bold leading-snug text-primary">
                {m.firstName} {m.lastName}
              </p>
              {fonction(m.rang) && <p className="mt-1 text-sm font-medium">{fonction(m.rang)}</p>}
              {m.mandateStart && (
                <p className="mt-auto pt-2 text-xs text-muted-foreground">
                  En fonction depuis le {formatDate(m.mandateStart).replace(/^1 /, "1er ")}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {n > 0 && n !== 2 && (
        <p className="mt-3 text-sm leading-relaxed">
          {n === 1
            ? "Chaque canton élit deux conseillers ; le répertoire n'en liste qu'un pour celui-ci."
            : `Chaque canton élit deux conseillers ; le répertoire en liste ${NOMBRES[n] ?? n} pour celui-ci, tous repris ici.`}
        </p>
      )}
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        Liste tirée du registre officiel, pas des résultats de 2021 : un siège a pu changer de
        titulaire depuis l{"'"}élection.
      </p>
      {departement && (
        <Link href={departement.href} prefetch={false} className={LIEN_BLOC}>
          Tout le conseil départemental ({departement.name}) <span aria-hidden="true">→</span>
        </Link>
      )}
      <LigneSource
        className="mt-2"
        periode={registerDate ? `Registre du ${formatDate(registerDate)}` : undefined}
        sources={[RNE_SOURCE]}
        licence="Licence Ouverte 2.0"
      />
    </SectionCard>
  );
}
