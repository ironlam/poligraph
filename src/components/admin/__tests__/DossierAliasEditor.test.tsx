import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const actions = vi.hoisted(() => ({
  createDossierAlias: vi.fn(),
  deleteDossierAlias: vi.fn(),
  publishDossierAlias: vi.fn(),
  updateDossierAliasSources: vi.fn(),
}));
vi.mock("@/app/admin/dossiers/[id]/alias-actions", () => actions);
import { DossierAliasEditor } from "../DossierAliasEditor";
const sources = [
  { url: "https://www.senat.fr/exemple", label: "Sénat" },
  { url: "https://www.assemblee-nationale.fr/exemple", label: "Assemblée nationale" },
];

beforeEach(() => {
  vi.resetAllMocks();
  actions.createDossierAlias.mockResolvedValue({ ok: true });
  actions.updateDossierAliasSources.mockResolvedValue({ ok: true });
});
describe("revue des sources des alias", () => {
  it("affiche toutes les sources avant publication et permet leur édition", async () => {
    render(
      <DossierAliasEditor
        dossierId="dossier"
        aliases={[
          {
            id: "alias",
            label: "Loi exemple",
            kind: "COMMON",
            status: "DRAFT",
            isPreferred: false,
            sources,
          },
        ]}
      />
    );
    // Le type s'affiche par son libellé (sur la ligne et dans la liste de choix), jamais par son code.
    expect(screen.getAllByText("Courant")).toHaveLength(2);
    expect(screen.queryByText("COMMON")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sénat (source externe)" })).toHaveAttribute(
      "href",
      sources[0]!.url
    );
    expect(
      screen.getByRole("link", { name: "Assemblée nationale (source externe)" })
    ).toHaveAttribute("rel", "noopener noreferrer");
    fireEvent.click(screen.getByText("Modifier les références"));
    const submit = screen.getByRole("button", { name: "Enregistrer et remettre en brouillon" });
    fireEvent.submit(submit.closest("form")!);
    await waitFor(() =>
      expect(actions.updateDossierAliasSources).toHaveBeenCalledWith("alias", sources)
    );
  });
  it("transmet plusieurs sources à la création", async () => {
    render(<DossierAliasEditor dossierId="dossier" aliases={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter une référence" }));
    const form = screen.getByRole("button", { name: "Ajouter le nom d’usage" }).closest("form")!;
    const fields = within(form);
    fireEvent.change(fields.getByLabelText("Nom d’usage"), { target: { value: "Loi exemple" } });
    sources.forEach((source, i) => {
      fireEvent.change(fields.getByLabelText(`URL de la source ${i + 1}`), {
        target: { value: source.url },
      });
      fireEvent.change(fields.getByLabelText(`Nom de la source ${i + 1}`), {
        target: { value: source.label },
      });
    });
    fireEvent.submit(form);
    await waitFor(() =>
      expect(actions.createDossierAlias).toHaveBeenCalledWith({
        dossierId: "dossier",
        label: "Loi exemple",
        kind: "COMMON",
        sources,
      })
    );
  });
  it("ne supprime un nom d’usage qu’après confirmation", async () => {
    render(
      <DossierAliasEditor
        dossierId="dossier"
        aliases={[
          {
            id: "alias",
            label: "Loi exemple",
            kind: "COMMON",
            status: "DRAFT",
            isPreferred: false,
            sources,
          },
        ]}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Supprimer" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("Loi exemple");
    expect(actions.deleteDossierAlias).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Annuler" }));
    expect(actions.deleteDossierAlias).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Supprimer" }));
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Supprimer" })
    );
    await waitFor(() => expect(actions.deleteDossierAlias).toHaveBeenCalledWith("alias"));
  });
});
