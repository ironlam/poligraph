import { describe, expect, it } from "vitest";
import { listCarriedSubtopics } from "../carried-subtopics";

type Assignment = Parameters<typeof listCarriedSubtopics>[0][number];

function assignment(id: string, over: Partial<Assignment> = {}): Assignment {
  return {
    subtopicId: id,
    status: "SUGGESTED",
    method: "carried-forward",
    subtopic: { label: id, active: true },
    ...over,
  };
}

describe("listCarriedSubtopics", () => {
  it("ne retient que les reports en attente sur un sous-thème actif", () => {
    expect(
      listCarriedSubtopics([
        assignment("reporte"),
        assignment("propose-par-ia", { method: "llm" }),
        assignment("refuse", { status: "REJECTED" }),
        assignment("inactif", { subtopic: { label: "inactif", active: false } }),
      ])
    ).toEqual([{ id: "reporte", label: "reporte" }]);
  });

  it("ne propose pas plus que la place restante", () => {
    expect(
      listCarriedSubtopics([
        assignment("deja-valide", { status: "APPROVED" }),
        assignment("a"),
        assignment("b"),
        assignment("c"),
      ]).map((item) => item.id)
    ).toEqual(["a", "b"]);
  });
});
