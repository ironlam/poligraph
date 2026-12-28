"use client";

import { ActionLink } from "@/components/ui/ActionLink";
import { memo, useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { NO_DATA_COLOR, getContrastTextColor, getPartyColor } from "@/config/party-colors";
import { nuanceLabel } from "@/config/nuances-municipales-2026";
import { formatPct } from "@/lib/utils";

// Dynamic imports to avoid SSR issues with react-simple-maps
const MapSpinner = () => (
  <div className="flex items-center justify-center h-64 text-muted-foreground">
    <div className="size-8 animate-spin rounded-full border-4 border-current border-t-transparent" />
  </div>
);

const ComposableMap = dynamic(() => import("react-simple-maps").then((m) => m.ComposableMap), {
  ssr: false,
  loading: MapSpinner,
});
const Geographies = dynamic(() => import("react-simple-maps").then((m) => m.Geographies), {
  ssr: false,
});
const Geography = dynamic(() => import("react-simple-maps").then((m) => m.Geography), {
  ssr: false,
});

const geoUrl = "/data/departements.geojson";

// Île-de-France department codes
const IDF_CODES = ["75", "77", "78", "91", "92", "93", "94", "95"];

// DOM-TOM codes for separate display
const DOMTOM_CODES = ["971", "972", "973", "974", "976"];
const DOMTOM_NAMES: Record<string, string> = {
  "971": "Guadeloupe",
  "972": "Martinique",
  "973": "Guyane",
  "974": "La Réunion",
  "976": "Mayotte",
};
const IDF_NAMES: Record<string, string> = {
  "75": "Paris",
  "77": "Seine-et-Marne",
  "78": "Yvelines",
  "91": "Essonne",
  "92": "Hauts-de-Seine",
  "93": "Seine-Saint-Denis",
  "94": "Val-de-Marne",
  "95": "Val-d'Oise",
};

export interface PartyMapDepartment {
  code: string;
  name: string;
  parties: Array<{ label: string; listCount: number }>;
  totalLists: number;
  dominantParty: string | null;
}

interface PartyMapProps {
  departments: PartyMapDepartment[];
  mini?: boolean;
}

interface TooltipState {
  x: number;
  y: number;
  dept: PartyMapDepartment;
}

function PartyMapComponent({ departments, mini = false }: PartyMapProps) {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [selectedDept, setSelectedDept] = useState<PartyMapDepartment | null>(null);

  // Build lookup map
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.code, d])), [departments]);

  const getColor = useCallback(
    (code: string) => {
      const dept = deptMap.get(code);
      if (!dept) return NO_DATA_COLOR;
      return getPartyColor(dept.dominantParty);
    },
    [deptMap]
  );

  const handleHover = useCallback(
    (dept: PartyMapDepartment | null, event?: React.MouseEvent) => {
      if (mini) return;
      if (dept && event) {
        setTooltip({ x: event.clientX, y: event.clientY, dept });
      } else {
        setTooltip(null);
      }
    },
    [mini]
  );

  const handleClick = useCallback(
    (dept: PartyMapDepartment) => {
      if (mini) return;
      setSelectedDept((prev) => (prev?.code === dept.code ? null : dept));
    },
    [mini]
  );

  const renderGeography = useCallback(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (geo: any) => {
      const code = geo.properties.code;
      const dept = deptMap.get(code);
      const isSelected = selectedDept?.code === code;

      return (
        <Geography
          key={geo.rsmKey}
          geography={geo}
          fill={getColor(code)}
          stroke="#ffffff"
          strokeWidth={isSelected ? 2 : 0.5}
          style={{
            default: {
              outline: "none",
              cursor: dept && !mini ? "pointer" : "default",
            },
            hover: {
              outline: "none",
              fill: mini ? getColor(code) : "#3b82f6",
              cursor: dept && !mini ? "pointer" : "default",
            },
            pressed: { outline: "none" },
          }}
          onMouseEnter={(event) => {
            if (dept) handleHover(dept, event);
          }}
          onMouseLeave={() => handleHover(null)}
          onClick={() => {
            if (dept) handleClick(dept);
          }}
          tabIndex={dept && !mini ? 0 : -1}
          role={mini ? undefined : "button"}
          aria-label={
            dept
              ? `${dept.name} : ${nuanceLabel(dept.dominantParty) ?? "aucune nuance"} (${dept.totalLists} listes)`
              : geo.properties.nom
          }
          onKeyDown={(e) => {
            if (!mini && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              if (dept) handleClick(dept);
            }
          }}
        />
      );
    },
    [deptMap, getColor, selectedDept, mini, handleHover, handleClick]
  );

  // Extract DOM-TOM departments for separate display
  const domtomDepts = DOMTOM_CODES.map((code) => deptMap.get(code)).filter(
    Boolean
  ) as PartyMapDepartment[];

  if (mini) {
    return (
      <div className="relative w-full" style={{ height: 320 }}>
        <ComposableMap
          projection="geoMercator"
          projectionConfig={{ center: [2.5, 46.2], scale: 1800 }}
          className="w-full h-full"
          style={{ width: "100%", height: "100%" }}
        >
          <Geographies geography={geoUrl}>
            {({ geographies }) => geographies.map((geo) => renderGeography(geo))}
          </Geographies>
        </ComposableMap>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col lg:flex-row gap-6">
      {/* Map area */}
      <div className="flex-1 min-w-0">
        <div className="relative" style={{ height: 520 }}>
          {/* Main France map */}
          <ComposableMap
            projection="geoMercator"
            projectionConfig={{ center: [2.5, 46.2], scale: 2400 }}
            className="w-full h-full"
            style={{ width: "100%", height: "100%" }}
          >
            <Geographies geography={geoUrl}>
              {({ geographies }) => geographies.map((geo) => renderGeography(geo))}
            </Geographies>
          </ComposableMap>

          {/* Île-de-France inset (hidden on mobile - too small for touch) */}
          <div
            aria-label="Carte de l'Île-de-France"
            className="hidden md:block absolute top-2 right-2 border rounded-lg overflow-hidden bg-white/85 dark:bg-gray-900/85 backdrop-blur-sm"
            style={{ width: 200, height: 180 }}
          >
            <div className="text-[10px] font-medium text-center py-1 text-muted-foreground border-b">
              Île-de-France
            </div>
            <ComposableMap
              projection="geoMercator"
              projectionConfig={{ center: [2.35, 48.86], scale: 12000 }}
              style={{ width: "100%", height: "calc(100% - 24px)" }}
            >
              <Geographies geography={geoUrl}>
                {({ geographies }) =>
                  geographies
                    .filter((geo) => IDF_CODES.includes(geo.properties.code))
                    .map((geo) => renderGeography(geo))
                }
              </Geographies>
            </ComposableMap>
          </div>
        </div>

        {/* Île-de-France buttons (mobile only - replaces inset map) */}
        <div
          aria-label="Départements d'Île-de-France"
          className="flex md:hidden flex-wrap justify-center gap-2 py-2 border-t border-border/50"
        >
          <span className="text-xs text-muted-foreground self-center mr-2">Île-de-France :</span>
          {IDF_CODES.map((code) => {
            const dept = deptMap.get(code);
            const isSelected = selectedDept?.code === code;
            const color = getColor(code);

            return (
              <button
                key={code}
                onClick={() => dept && handleClick(dept)}
                className={`flex items-center gap-1 px-2 py-1 rounded text-xs transition-all ${
                  isSelected ? "ring-2 ring-primary" : ""
                } ${dept ? "cursor-pointer hover:opacity-80" : "opacity-50 cursor-default"}`}
                style={{ backgroundColor: color }}
                disabled={!dept}
                title={
                  dept
                    ? `${IDF_NAMES[code]} : ${nuanceLabel(dept.dominantParty) ?? "aucune"} (${dept.totalLists} listes)`
                    : IDF_NAMES[code]
                }
              >
                <span style={{ color: getContrastTextColor(color) }}>{IDF_NAMES[code]}</span>
              </button>
            );
          })}
        </div>

        {/* DOM-TOM buttons */}
        {domtomDepts.length > 0 && (
          <div
            aria-label="Territoires d'outre-mer"
            className="flex flex-wrap justify-center gap-2 py-2 border-t border-border/50"
          >
            <span className="text-xs text-muted-foreground self-center mr-2">Outre-mer :</span>
            {DOMTOM_CODES.map((code) => {
              const dept = deptMap.get(code);
              const isSelected = selectedDept?.code === code;
              const color = getColor(code);

              return (
                <button
                  key={code}
                  onClick={() => dept && handleClick(dept)}
                  onMouseEnter={(e) => dept && handleHover(dept, e)}
                  onMouseLeave={() => handleHover(null)}
                  className={`flex items-center gap-1 px-2 py-1 rounded text-xs transition-all ${
                    isSelected ? "ring-2 ring-primary" : ""
                  } ${dept ? "cursor-pointer hover:opacity-80" : "opacity-50 cursor-default"}`}
                  style={{ backgroundColor: color }}
                  disabled={!dept}
                  title={
                    dept
                      ? `${DOMTOM_NAMES[code]} : ${nuanceLabel(dept.dominantParty) ?? "—"} (${dept.totalLists} listes)`
                      : DOMTOM_NAMES[code]
                  }
                >
                  <span style={{ color: getContrastTextColor(color) }}>
                    {DOMTOM_NAMES[code]} &middot; {nuanceLabel(dept?.dominantParty ?? null) ?? "—"}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Sidebar: department details */}
      {selectedDept && (
        <aside className="w-full lg:w-72 shrink-0 border rounded-lg p-4 bg-card lg:max-h-[560px] overflow-y-auto">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-lg">{selectedDept.name}</h3>
            <button
              onClick={() => setSelectedDept(null)}
              className="text-muted-foreground hover:text-foreground text-sm"
              aria-label="Fermer"
            >
              ✕
            </button>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            {selectedDept.totalLists} listes au total
          </p>
          <div className="space-y-2">
            {selectedDept.parties.map((party) => {
              const pct =
                selectedDept.totalLists > 0
                  ? formatPct((party.listCount / selectedDept.totalLists) * 100)
                  : formatPct(0);
              return (
                <div key={party.label} className="flex items-center gap-2">
                  <div
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: getPartyColor(party.label) }}
                  />
                  <span className="text-sm flex-1 truncate">{nuanceLabel(party.label)}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {party.listCount} ({pct})
                  </span>
                </div>
              );
            })}
          </div>
          <ActionLink
            href={`/elections/municipales-2026/departements/${selectedDept.code}`}
            className="mt-4"
          >
            Voir les communes de ce département
          </ActionLink>
        </aside>
      )}

      {/* Tooltip */}
      {tooltip && (
        <div
          className="fixed z-50 pointer-events-none bg-popover text-popover-foreground border rounded-lg shadow-lg p-3 text-sm"
          style={{
            left: tooltip.x + 12,
            top: tooltip.y - 8,
            maxWidth: 260,
          }}
        >
          <p className="font-semibold mb-1">
            {tooltip.dept.name} ({tooltip.dept.code})
          </p>
          <p className="text-xs text-muted-foreground mb-2">{tooltip.dept.totalLists} listes</p>
          {tooltip.dept.parties.slice(0, 3).map((party) => (
            <div key={party.label} className="flex items-center gap-2 text-xs">
              <div
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: getPartyColor(party.label) }}
              />
              <span className="flex-1 truncate">{nuanceLabel(party.label)}</span>
              <span className="tabular-nums">{party.listCount}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export const PartyMap = memo(PartyMapComponent);
