import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actionsMock = vi.hoisted(() => ({
  createPositionLinkAction: vi.fn(async () => ({ ok: true })),
  confirmPositionLinkAction: vi.fn(async () => ({ ok: true })),
  deletePositionLinkAction: vi.fn(async () => ({ ok: true })),
}));
vi.mock("../actions", () => actionsMock);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { PositionLinksPanel } from "./PositionLinksPanel";

const base = {
  measureId: "m-1",
  revisionId: "rev-1",
  candidateName: "Camille Rivière",
  links: [],
  search: "",
  results: [],
  total: 0,
};

const link = {
  id: "pl-1",
  rationale: "L'une supprime le fonds, l'autre le double.",
  checkedAt: "25 décembre 2026",
  otherMeasureId: "m-2",
  otherRevisionId: "rev-2",
  otherText: "Doubler le fonds",
  otherDate: "2 décembre 2026",
};

describe("PositionLinksPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("n'offre la confirmation que pour un lien dont un texte a changé", async () => {
    const { rerender } = render(
      <PositionLinksPanel {...base} links={[{ ...link, state: "CURRENT" }]} />
    );
    expect(screen.getByText("Affiché")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmer le lien" })).not.toBeInTheDocument();

    rerender(<PositionLinksPanel {...base} links={[{ ...link, state: "REWORDED" }]} />);
    expect(screen.getByText("À revérifier")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirmer le lien" }));
    await waitFor(() =>
      expect(actionsMock.confirmPositionLinkAction).toHaveBeenCalledWith({
        linkId: "pl-1",
        measureId: "m-1",
        revisionId: "rev-1",
        otherMeasureId: "m-2",
        otherRevisionId: "rev-2",
      })
    );
  });

  it("n'active la validation qu'avec une mesure choisie et une justification", async () => {
    render(
      <PositionLinksPanel
        {...base}
        search="fonds"
        results={[{ id: "m-2", revisionId: "rev-2", text: "Doubler le fonds", meta: "2026" }]}
        total={1}
      />
    );
    const submit = screen.getByRole("button", { name: "Valider et afficher sur les deux fiches" });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole("radio"));
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Justification (interne, non publiée)"), {
      target: { value: "Deux positions opposées." },
    });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() =>
      expect(actionsMock.createPositionLinkAction).toHaveBeenCalledWith({
        measureId: "m-1",
        revisionId: "rev-1",
        otherMeasureId: "m-2",
        otherRevisionId: "rev-2",
        rationale: "Deux positions opposées.",
      })
    );
  });

  it("ne propose aucun lien depuis une mesure qui n'est pas publique", () => {
    render(<PositionLinksPanel {...base} revisionId={null} />);
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.getByText(/Seule une mesure publiée/)).toBeInTheDocument();
  });
});
