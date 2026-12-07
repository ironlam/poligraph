import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/data/factcheck-financial-context", () => ({ getPublicFinancialContext: vi.fn() }));
vi.mock("@/lib/data/presidential-hatvp-declarations", () => ({
  getPresidentialHatvpDeclarations: vi.fn().mockResolvedValue(null),
}));

import { chapterNumbers } from "../FactCheckChapters";
import { FactCheckPeople } from "@/components/factchecks/FactCheckPeople";
import { EMPTY_FACTCHECK_CONTEXT, type FactCheckContext } from "@/lib/data/factcheck-context";

const author = {
  slug: "sarah-knafo",
  fullName: "Sarah Knafo",
  civility: "Mme",
  photoUrl: null,
  blobPhotoUrl: null,
  mandateTitle: null,
  mandateType: null,
  constituency: null,
  group: null,
  party: null,
};
const none = { claimants: 0, subjects: 0, subjectLinks: 0, references: 0 };

describe("numérotation des chapitres", () => {
  it("numérote les trois chapitres quand chacun a un bloc", () => {
    const context: FactCheckContext = {
      ...EMPTY_FACTCHECK_CONTEXT,
      author: { ...author, mandateType: "DEPUTE" },
      party: { slug: "x", name: "X", shortName: "X", factCheckCount: 1, personCount: 1 },
    };
    expect(chapterNumbers(context, { ...none, subjects: 1 })).toEqual({
      people: 1,
      parliament: 2,
      programme: 3,
    });
  });

  it("masque le chapitre vide et numérote le suivant à la suite", () => {
    const context: FactCheckContext = {
      ...EMPTY_FACTCHECK_CONTEXT,
      author,
      party: { slug: "x", name: "X", shortName: "X", factCheckCount: 1, personCount: 1 },
    };
    expect(chapterNumbers(context, { ...none, subjects: 1 })).toEqual({
      people: 1,
      parliament: null,
      programme: 2,
    });
  });

  it("n'ouvre aucun chapitre sur l'auteur quand il n'y en a pas", () => {
    expect(chapterNumbers(EMPTY_FACTCHECK_CONTEXT, { ...none, claimants: 2 })).toEqual({
      people: 1,
      parliament: null,
      programme: null,
    });
    expect(chapterNumbers(EMPTY_FACTCHECK_CONTEXT, none)).toEqual({
      people: null,
      parliament: null,
      programme: null,
    });
  });
});

describe("personnes mentionnées", () => {
  it("dit que la personne mentionnée n'est pas l'auteur, accordé à sa civilité", () => {
    render(
      <FactCheckPeople
        variant="subject"
        people={[
          {
            slug: "emmanuel-gregoire",
            fullName: "Emmanuel Grégoire",
            partyShortName: "PS",
            civility: "M.",
          },
          { slug: "anne-hidalgo", fullName: "Anne Hidalgo", partyShortName: "PS", civility: "Mme" },
        ]}
      />
    );
    expect(
      screen.getByRole("heading", { name: "Personnes mentionnées dans ce fact-check" })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /est mentionné dans ce fact-check\. Il n'est pas l'auteur de la déclaration\./
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /est mentionnée dans ce fact-check\. Elle n'est pas l'autrice de la déclaration\./
      )
    ).toBeInTheDocument();
  });

  it("présente l'auteur sans la phrase de la personne mentionnée", () => {
    render(
      <FactCheckPeople
        variant="claimant"
        people={[{ slug: "sarah-knafo", fullName: "Sarah Knafo", partyShortName: "REC" }]}
      />
    );
    expect(screen.getByRole("heading", { name: "Auteur de la déclaration" })).toBeInTheDocument();
    expect(screen.queryByText(/n'est pas l'aut/)).toBeNull();
  });
});
