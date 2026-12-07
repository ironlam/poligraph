import { purchasesHref, cities } from "@/lib/budget/explorer";
import Link from "next/link";
import { ComptesSerie } from "@/components/territoires/ComptesSerie";
import { RapportsCrc } from "@/components/territoires/RapportsCrc";
import type { ComptesScale } from "@/config/territoire-comptes";
import type { ComptesTerritoire } from "@/lib/data/territoire-comptes";
import type { FilEvenement } from "@/lib/data/territoire-fil";
import { communeSeuleLigne, comptesPhrase } from "@/lib/territoires/comptes-phrase";

const ECHELLE: Record<ComptesScale, string> = {
  COM: "commune",
  DEP: "département",
  REG: "région",
  EPCI: "intercommunalité",
};

/** Body of the four /budget sub-pages: back link, title, answer sentence, series. */
export function BudgetPage({
  retour,
  titre,
  comptes,
  scale,
  intercommunalites = [],
  rapports = [],
  buyerCode,
}: {
  retour: { label: string; href: string };
  titre: string;
  comptes: ComptesTerritoire;
  scale: ComptesScale;
  /** Commune scale only: names of the intercommunalities it belongs to. */
  intercommunalites?: readonly string[];
  /** Published audit chamber reports on the collectivity, listed under the series. */
  rapports?: FilEvenement[];
  buyerCode?: string;
}) {
  const phrase = comptesPhrase(comptes, scale);
  const seule = scale === "COM" ? communeSeuleLigne(intercommunalites) : null;
  return (
    <div className="territoire-lecture container mx-auto max-w-3xl px-4 py-6 md:py-8">
      <nav aria-label="Fil d'Ariane" className="text-sm">
        <Link
          href={retour.href}
          prefetch={false}
          className="inline-flex min-h-11 items-center underline underline-offset-2"
        >
          {retour.label}
        </Link>
      </nav>
      <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight md:text-3xl">
        {titre}
      </h1>
      {phrase && <p className="mt-3 text-base">{phrase}</p>}
      {seule && <p className="mt-3 text-sm">{seule}</p>}
      <div className="mt-6">
        <ComptesSerie comptes={comptes} territoire={`${retour.label} (${ECHELLE[scale]})`} />
      </div>
      {buyerCode && cities.some((city) => city.code === buyerCode) && (
        <Link
          className="inline-flex min-h-11 items-center font-semibold text-link underline"
          href={purchasesHref(buyerCode)}
        >
          Consulter les achats et frais de cette collectivité
        </Link>
      )}
      {rapports.length > 0 && (
        <div className="mt-6">
          <RapportsCrc rapports={rapports} />
        </div>
      )}
    </div>
  );
}
