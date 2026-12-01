import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  ArticleAffairCasePanel,
  type CasePanelAffair,
} from "@/components/admin/ArticleAffairCasePanel";

// Dossier commun (#1479, lot 2), depuis l'atelier presse. Un article qui cite plusieurs
// personnes ne prouve pas une procédure commune : rien n'est coché d'office.

const affair = (id: string, name: string, caseRef: CasePanelAffair["case"] = null) => ({
  id,
  title: `Affaire ${name}`,
  publicationStatus: "PUBLISHED",
  politician: { fullName: name },
  case: caseRef,
});

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ caseId: "c1" }) });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const button = () => screen.getByRole("button", { name: "Rattacher au même dossier" });

describe("ArticleAffairCasePanel", () => {
  it("ne coche aucune fiche d'office", () => {
    render(
      <ArticleAffairCasePanel affairs={[affair("a", "A"), affair("b", "B")]} onDone={vi.fn()} />
    );
    for (const box of screen.getAllByRole("checkbox")) expect(box).not.toBeChecked();
    expect(button()).toBeDisabled();
  });

  it("exige un titre quand aucune fiche n'a de dossier, puis envoie les fiches cochées", async () => {
    const onDone = vi.fn();
    render(
      <ArticleAffairCasePanel affairs={[affair("a", "A"), affair("b", "B")]} onDone={onDone} />
    );
    const user = userEvent.setup();
    for (const box of screen.getAllByRole("checkbox")) await user.click(box);
    expect(button()).toBeDisabled();

    await user.type(screen.getByLabelText("Titre du nouveau dossier"), "Emplois fictifs");
    await user.click(button());

    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({
      affairIds: ["a", "b"],
      title: "Emplois fictifs",
    });
    expect(onDone).toHaveBeenCalled();
  });

  it("rejoint le dossier existant sans demander de titre", async () => {
    render(
      <ArticleAffairCasePanel
        affairs={[affair("a", "A", { id: "c1", title: "Dossier libyen" }), affair("b", "B")]}
        onDone={vi.fn()}
      />
    );
    const user = userEvent.setup();
    for (const box of screen.getAllByRole("checkbox")) await user.click(box);
    expect(screen.queryByLabelText("Titre du nouveau dossier")).toBeNull();
    await user.click(button());
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ affairIds: ["a", "b"] });
  });

  it("bloque deux dossiers différents", async () => {
    render(
      <ArticleAffairCasePanel
        affairs={[
          affair("a", "A", { id: "c1", title: "Un" }),
          affair("b", "B", { id: "c2", title: "Deux" }),
        ]}
        onDone={vi.fn()}
      />
    );
    const user = userEvent.setup();
    for (const box of screen.getAllByRole("checkbox")) await user.click(box);
    expect(screen.getByRole("alert")).toHaveTextContent("dossiers différents");
    expect(button()).toBeDisabled();
  });
});
