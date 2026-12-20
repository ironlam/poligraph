import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { QueueRow, QueueFilters } from "../_data/queue-query";

// Mock the server actions module so we can observe the export call without a DB.
const exportPolicyTitlesCsv = vi.fn(async (_filters: QueueFilters) => "scrutinId\n");
vi.mock("../actions", () => ({
  exportPolicyTitlesCsv: (filters: QueueFilters) => exportPolicyTitlesCsv(filters),
  batchApprove: vi.fn(),
  batchRegenerate: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));

import { QueueTable } from "../_components/QueueTable";

function makeRow(scrutinId: string): QueueRow {
  return {
    scrutinId,
    scrutinExternalId: `EXT-${scrutinId}`,
    votingDate: new Date("2026-01-15T10:00:00Z"),
    officialTitleSnapshot: "Titre officiel",
    policyTitle: "Titre citoyen",
    proceduralLabel: "Vote solennel",
    status: "NEEDS_REVIEW",
    confidence: "LOW",
    generationSource: "MODEL",
    substanceDepth: "POLICY",
    evidenceCount: 2,
    warningCount: 0,
    hasBlocker: false,
    regenerationStatus: "NONE",
    isSubAmendment: false,
    result: "ADOPTED",
  };
}

beforeEach(() => {
  exportPolicyTitlesCsv.mockClear();
  // jsdom does not implement these; the export handler uses them to trigger a download.
  globalThis.URL.createObjectURL = vi.fn(() => "blob:mock");
  globalThis.URL.revokeObjectURL = vi.fn();
  // Stub the anchor click so jsdom does not warn about unimplemented navigation.
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

describe("export CSV de la file des titres", () => {
  it("est visible sans aucune ligne cochée et exporte avec les filtres à l'écran", async () => {
    const filters: QueueFilters = {
      status: ["NEEDS_REVIEW"],
      confidence: ["LOW"],
      q: "marker-xyz",
    };
    render(<QueueTable rows={[makeRow("S1")]} total={1} filters={filters} />);

    // Rien n'est coché : la barre de sélection est absente, l'export reste là.
    expect(screen.queryByText(/sélectionné/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Exporter la liste filtrée" }));

    await waitFor(() => expect(exportPolicyTitlesCsv).toHaveBeenCalledTimes(1));
    expect(exportPolicyTitlesCsv).toHaveBeenCalledWith(filters);
  });

  it("ne se répète pas dans la barre de sélection", () => {
    render(<QueueTable rows={[makeRow("S1")]} total={1} filters={{}} />);

    fireEvent.click(screen.getAllByRole("checkbox", { name: "Tout sélectionner" })[0]!);

    expect(screen.getByText(/1 sélectionné/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Exporter/ })).toHaveLength(1);
  });
});
