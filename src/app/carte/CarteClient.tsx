"use client";

import { useState, useCallback } from "react";
import { useTheme } from "next-themes";
import dynamic from "next/dynamic";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import {
  DepartmentTooltip,
  MapFilters,
  MapLegend,
  MapSidebar,
  MobileMapView,
} from "@/components/map";
import type { DisplayMode } from "@/components/map";
import type { MapDepartmentData } from "@/types/election-map";
import { Card, CardContent } from "@/components/ui/card";

// Dynamic import for map to avoid SSR issues
const DepartmentMap = dynamic(
  () => import("@/components/map/DepartmentMap").then((m) => m.DepartmentMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center h-[500px] bg-muted/30 rounded-lg">
        <div className="flex flex-col items-center gap-2">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          <span className="text-sm text-muted-foreground">Chargement de la carte...</span>
        </div>
      </div>
    ),
  }
);

interface CarteClientProps {
  initialDepartments: MapDepartmentData[];
  totalSeats: number;
}

export function CarteClient({ initialDepartments, totalSeats }: CarteClientProps) {
  const { resolvedTheme } = useTheme();
  const isDarkMode = resolvedTheme === "dark";
  const isMobile = useMediaQuery("(max-width: 768px)");

  const [mode, setMode] = useState<DisplayMode>("party");

  // Tooltip state
  const [hoveredDept, setHoveredDept] = useState<MapDepartmentData | null>(null);
  const [tooltipPosition, setTooltipPosition] = useState({ x: 0, y: 0 });

  // Sidebar state
  const [selectedDept, setSelectedDept] = useState<MapDepartmentData | null>(null);

  const handleDepartmentHover = useCallback(
    (dept: MapDepartmentData | null, event?: React.MouseEvent) => {
      setHoveredDept(dept);
      if (event && dept) {
        setTooltipPosition({ x: event.clientX, y: event.clientY });
      }
    },
    []
  );

  const handleDepartmentClick = useCallback((dept: MapDepartmentData) => {
    setSelectedDept(dept);
  }, []);

  const handleCloseSidebar = useCallback(() => {
    setSelectedDept(null);
  }, []);

  // Show mobile list view on small screens
  if (isMobile) {
    return (
      <div className="space-y-4">
        {/* Stats summary */}
        <Card>
          <CardContent className="p-3 text-center">
            <div className="text-2xl font-bold">{totalSeats}</div>
            <div className="text-xs text-muted-foreground">Sièges (Législatives 2024)</div>
          </CardContent>
        </Card>

        {/* Filters */}
        <div className="flex justify-center">
          <MapFilters mode={mode} onModeChange={setMode} />
        </div>

        {/* Mobile list */}
        <MobileMapView departments={initialDepartments} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Stats and filters */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="text-center">
          <div className="text-3xl font-bold">{totalSeats}</div>
          <div className="text-sm text-muted-foreground">Sièges (Législatives 2024)</div>
        </div>

        <MapFilters mode={mode} onModeChange={setMode} />
      </div>

      {/* Map and sidebar container */}
      <div className="relative flex">
        {/* Map */}
        <div
          className={`flex-1 h-[450px] lg:h-[600px] bg-muted/20 rounded-lg overflow-hidden transition-all ${
            selectedDept ? "lg:mr-80" : ""
          }`}
        >
          <DepartmentMap
            departments={initialDepartments}
            mode={mode}
            onDepartmentHover={handleDepartmentHover}
            onDepartmentClick={handleDepartmentClick}
            selectedDepartment={selectedDept?.code || null}
            isDarkMode={isDarkMode}
          />
        </div>

        {/* Sidebar */}
        {selectedDept && (
          <div className="absolute right-0 top-0 h-[450px] lg:h-[600px] w-80 hidden lg:block">
            <MapSidebar department={selectedDept} onClose={handleCloseSidebar} />
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex justify-between items-start">
        <MapLegend mode={mode} departments={initialDepartments} isDarkMode={isDarkMode} />
        <div className="text-xs text-muted-foreground">
          Cliquez sur un département pour voir les détails
        </div>
      </div>

      {/* Tooltip */}
      {hoveredDept && !selectedDept && (
        <DepartmentTooltip department={hoveredDept} position={tooltipPosition} />
      )}
    </div>
  );
}
