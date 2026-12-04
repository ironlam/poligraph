import type { BandeauFilterOption } from "@/components/ui/BandeauFilterForm";

/** Outlet options of the /factchecks filter bar. The verdict is filtered by the scale pills. */
export function sourceFilterOptions(
  sources: { name: string; count: number }[]
): BandeauFilterOption[] {
  return [
    { value: "", label: "Toutes les rédactions" },
    ...sources.map((s) => ({ value: s.name, label: `${s.name} (${s.count})` })),
  ];
}
