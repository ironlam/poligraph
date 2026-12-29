import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FicheImportActionResult, FicheImportReport } from "@/types/fiche-import";

const action = vi.hoisted(() => vi.fn());
vi.mock("../actions", () => ({ ficheImportAction: action }));

import { FicheImportForm } from "../FicheImportForm";

const report = (overrides: Partial<FicheImportReport> = {}): FicheImportReport => ({
  notices: [],
  errors: [],
  warnings: [],
  target: { kind: "new", fullName: "Pierre Exemple", homonyms: [] },
  changes: [],
  counts: { mandates: 3, affairs: 1, sources: 2, events: 4 },
  ...overrides,
});

const homonym = {
  id: "pol_1",
  publicId: "PG-000042",
  slug: "pierre-exemple",
  fullName: "Pierre Exemple",
  birthDate: "1960-01-01",
  birthPlace: null,
  publicationStatus: "PUBLISHED",
  party: null,
  mandates: [],
};

const TEXT =
  '{"format":"poligraph-fiche/1","politician":{"firstName":"Pierre","lastName":"Exemple"}}';

async function paste(user: ReturnType<typeof userEvent.setup>) {
  const area = screen.getByLabelText("JSON de la fiche");
  await user.click(area);
  await user.paste(TEXT);
}

beforeEach(() => action.mockReset());

describe("FicheImportForm", () => {
  it("vérifie avant d'autoriser l'import, puis importe", async () => {
    const user = userEvent.setup();
    action.mockResolvedValueOnce({
      kind: "report",
      report: report(),
    } satisfies FicheImportActionResult);
    render(<FicheImportForm template="{}" prompt="consigne" />);

    const importButton = screen.getByRole("button", { name: "Importer" });
    expect(importButton).toBeDisabled();

    await paste(user);
    await user.click(screen.getByRole("button", { name: "Vérifier" }));
    expect(await screen.findByText("Ce que l'import va faire")).toBeInTheDocument();
    expect(action).toHaveBeenLastCalledWith({
      mode: "check",
      text: TEXT,
      acknowledgedHomonymIds: [],
    });
    expect(importButton).toBeEnabled();

    action.mockResolvedValueOnce({
      kind: "imported",
      report: report(),
      created: {
        politician: { id: "pol_new", fullName: "Pierre Exemple", created: true },
        applied: { created: 8, updated: 0 },
        affairs: [{ id: "aff_1", title: "Procès", created: true }],
        warnings: [],
      },
    } satisfies FicheImportActionResult);
    await user.click(importButton);
    expect(await screen.findByText(/Import terminé/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Procès" })).toHaveAttribute(
      "href",
      "/admin/affaires/aff_1"
    );
  });

  it("bloque l'import tant qu'une erreur reste", async () => {
    const user = userEvent.setup();
    action.mockResolvedValueOnce({
      kind: "report",
      report: report({ errors: ["mandat 1 : aucune commune"] }),
    });
    render(<FicheImportForm template="{}" prompt="consigne" />);
    await paste(user);
    await user.click(screen.getByRole("button", { name: "Vérifier" }));
    expect(await screen.findByText("mandat 1 : aucune commune")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Importer" })).toBeDisabled();
  });

  it("exige de trancher chaque homonyme, puis transmet le choix", async () => {
    const user = userEvent.setup();
    action.mockResolvedValue({
      kind: "report",
      report: report({ target: { kind: "new", fullName: "Pierre Exemple", homonyms: [homonym] } }),
    });
    render(<FicheImportForm template="{}" prompt="consigne" />);
    await paste(user);
    await user.click(screen.getByRole("button", { name: "Vérifier" }));

    const importButton = screen.getByRole("button", { name: "Importer" });
    await screen.findByText(/fiche\(s\) du même nom/);
    expect(importButton).toBeDisabled();

    await user.click(screen.getByLabelText("C'est une autre personne"));
    expect(importButton).toBeEnabled();
    await user.click(importButton);
    expect(action).toHaveBeenLastCalledWith({
      mode: "import",
      text: TEXT,
      acknowledgedHomonymIds: ["pol_1"],
    });
  });

  it("rattache l'import à l'homonyme choisi et revérifie", async () => {
    const user = userEvent.setup();
    action.mockResolvedValueOnce({
      kind: "report",
      report: report({ target: { kind: "new", fullName: "Pierre Exemple", homonyms: [homonym] } }),
    });
    action.mockResolvedValueOnce({ kind: "report", report: report() });
    render(<FicheImportForm template="{}" prompt="consigne" />);
    await paste(user);
    await user.click(screen.getByRole("button", { name: "Vérifier" }));
    await user.click(await screen.findByRole("button", { name: /rattacher/ }));

    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    const sent = action.mock.calls[1]![0] as { mode: string; text: string };
    expect(sent.mode).toBe("check");
    expect(sent.text).toContain('"existing": "PG-000042"');
    expect(sent.text).not.toContain("firstName");
  });

  it("fige le texte pendant une vérification pour que la réponse décrive ce qui est affiché", async () => {
    const user = userEvent.setup();
    let resolve: (value: FicheImportActionResult) => void = () => {};
    action.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    render(<FicheImportForm template="{}" prompt="consigne" />);
    await paste(user);
    await user.click(screen.getByRole("button", { name: "Vérifier" }));

    const area = screen.getByLabelText("JSON de la fiche");
    expect(area).toHaveAttribute("readonly");
    await user.type(area, "x");
    expect(area).toHaveValue(TEXT);

    resolve({ kind: "report", report: report() });
    await screen.findByText("Ce que l'import va faire");
    expect(area).not.toHaveAttribute("readonly");
  });

  it("invalide la vérification dès que le texte change", async () => {
    const user = userEvent.setup();
    action.mockResolvedValueOnce({ kind: "report", report: report() });
    render(<FicheImportForm template="{}" prompt="consigne" />);
    await paste(user);
    await user.click(screen.getByRole("button", { name: "Vérifier" }));
    await screen.findByText("Ce que l'import va faire");
    await user.type(screen.getByLabelText("JSON de la fiche"), " ");
    expect(screen.getByRole("button", { name: "Importer" })).toBeDisabled();
  });

  it("affiche le différentiel : avant et après, inchangés repliés, publiés à reporter", async () => {
    const user = userEvent.setup();
    action.mockResolvedValueOnce({
      kind: "report",
      report: report({
        target: {
          kind: "existing",
          id: "pol_1",
          publicId: "PG-000042",
          fullName: "Pierre Exemple",
          publicationStatus: "PUBLISHED",
        },
        changes: [
          {
            scope: "affaire",
            label: "Procès",
            action: "update",
            fields: [{ field: "status", before: "ENQUETE_PRELIMINAIRE", after: "PROCES_EN_COURS" }],
          },
          {
            scope: "affaire",
            label: "Ancienne affaire",
            action: "manual",
            fields: [{ field: "court", before: "∅", after: "Tribunal de Paris" }],
            note: "affaire publiée : à reporter dans son édition",
            href: "/admin/affaires/aff_9/edit",
          },
          { scope: "mandat", label: "Maire d'arrondissement", action: "unchanged", fields: [] },
        ],
      }),
    } satisfies FicheImportActionResult);
    render(<FicheImportForm template="{}" prompt="consigne" initialText={TEXT} />);
    await user.click(screen.getByRole("button", { name: "Vérifier" }));

    expect(
      await screen.findByText(/0 à créer, 1 à modifier, 1 inchangé\(s\), 1 à reporter/)
    ).toBeInTheDocument();
    expect(screen.getByText("PROCES_EN_COURS")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /à reporter dans son édition/ })).toHaveAttribute(
      "href",
      "/admin/affaires/aff_9/edit"
    );
    expect(screen.getByText(/Voir les 1 élément\(s\) inchangé\(s\)/)).toBeInTheDocument();
  });
});
