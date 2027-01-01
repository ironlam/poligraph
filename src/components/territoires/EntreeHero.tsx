import { REGIONS } from "@/config/regions";
import { territoireRegionPath } from "@/lib/territoires/paths";
import { RubriqueBandeau } from "@/components/ui/RubriqueBandeau";
import { TerritoireSearch } from "./TerritoireSearch";
import { TerritoryShape } from "./TerritoryShape";

const REGION_PATH_BY_NAME = new Map(REGIONS.map((r) => [r.name, territoireRegionPath(r.slug)]));

export function EntreeHero({ query = "" }: { query?: string }) {
  return (
    <RubriqueBandeau labelledBy="territoires-titre">
      <div className="flex items-center gap-10">
        <div className="min-w-0 max-w-3xl flex-1">
          <h1
            id="territoires-titre"
            className="font-display text-2xl font-extrabold leading-tight tracking-tight sm:text-4xl"
          >
            Les élus et les décisions de votre territoire
          </h1>
          <p className="mt-2.5 max-w-2xl text-base text-white/85 max-sm:sr-only">
            Commune, département, région : qui exerce quel mandat et les résultats des élections,
            avec la source officielle de chaque information.
          </p>
          <div className="mt-3 max-w-xl sm:mt-5">
            <TerritoireSearch defaultValue={query} />
          </div>
        </div>
        {/* Decorative mouse shortcut: the region list below is the real navigation. */}
        <TerritoryShape
          kind="france"
          tone="marine"
          className="hidden w-[320px] shrink-0 lg:block"
          regionHref={(name) => REGION_PATH_BY_NAME.get(name)}
        />
      </div>
    </RubriqueBandeau>
  );
}
