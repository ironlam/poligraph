import { ConseilMembres } from "@/components/territoires/ConseilMembres";
import { SectionCard } from "@/components/territoires/CommuneSections";
import { Executif } from "@/components/territoires/Executif";
import { SOUS_BLOC } from "@/components/territoires/classes";
import type { ConseilBlock } from "@/lib/data/territoires";
import { functionRank, rangsExecutif } from "@/lib/territoires/executif";

/**
 * Conseil communautaire of an intercommunality (lot D), as the national register of elected
 * officials lists it: the president, the vice-presidents by rank, the members by commune. No link
 * to a profile (D22) and no party: the register gives neither. Seats per commune are written in
 * alphabetical order of the communes, never ranked.
 */
export function ConseilCommunautaire({ conseil }: { conseil: ConseilBlock }) {
  if (conseil.state !== "DISPONIBLE") {
    return (
      <SectionCard id="conseil" title="Le conseil communautaire">
        <p className="text-sm">
          La composition de ce conseil ne figure pas dans le répertoire national des élus.
        </p>
      </SectionCard>
    );
  }
  const president = conseil.membres.find((m) => functionRank(m.functionLabel) === 0);
  return (
    <SectionCard id="conseil" title="Le conseil communautaire">
      <div className={SOUS_BLOC}>
        <p className="text-sm text-muted-foreground">Présidence du conseil communautaire</p>
        {president ? (
          <>
            <p className="font-display text-lg font-bold">
              {president.firstName} {president.lastName}
            </p>
            <p className="text-xs text-muted-foreground">
              D{"'"}après le répertoire national des élus
              {president.subdivisionLabel
                ? `, siège au titre de la commune de ${president.subdivisionLabel}`
                : ""}
              .
            </p>
          </>
        ) : (
          <p className="font-bold">Non renseignée dans le répertoire national des élus.</p>
        )}
      </div>
      <div className="mt-4 space-y-4">
        <Executif
          titre="Vice-présidence du conseil communautaire"
          rangs={rangsExecutif(conseil.membres)}
        />
        <ConseilMembres conseil={conseil} groupLabel="commune" />
      </div>
    </SectionCard>
  );
}
