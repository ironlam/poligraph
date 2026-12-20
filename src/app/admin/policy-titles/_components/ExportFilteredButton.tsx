"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { QueueFilters } from "../_data/queue-query";
import { exportPolicyTitlesCsv } from "../actions";

/**
 * Exports the whole filtered queue, not the checked rows: it sits in the header of the table,
 * visible without any selection. Pagination is ignored server-side.
 */
export function ExportFilteredButton({ filters }: { filters: QueueFilters }) {
  const [pending, startTransition] = useTransition();

  function runExport() {
    startTransition(async () => {
      try {
        const csv = await exportPolicyTitlesCsv(filters);
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `policy-titles-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Erreur lors de l'export CSV");
      }
    });
  }

  return (
    <Button type="button" size="sm" variant="outline" disabled={pending} onClick={runExport}>
      {pending ? "Export en cours…" : "Exporter la liste filtrée"}
    </Button>
  );
}
