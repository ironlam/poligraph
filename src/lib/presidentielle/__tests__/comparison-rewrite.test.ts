import { describe, expect, it } from "vitest";
import {
  PRESIDENTIAL_COMPARISON_PATH,
  PRESIDENTIAL_COMPARISON_SELECTION_PATH,
  presidentialComparisonRewritePath,
} from "../comparison-rewrite";

describe("presidentialComparisonRewritePath", () => {
  const rewrite = (query: string) =>
    presidentialComparisonRewritePath(PRESIDENTIAL_COMPARISON_PATH, new URLSearchParams(query));

  it("laisse la page nue et les paramètres de suivi à la page statique", () => {
    expect(rewrite("")).toBeNull();
    expect(rewrite("utm_source=bsky")).toBeNull();
  });

  it("envoie toute sélection vers la route interne, requête conservée par le proxy", () => {
    expect(rewrite("candidat=a&candidat=b&theme=sante")).toBe(
      PRESIDENTIAL_COMPARISON_SELECTION_PATH
    );
    expect(rewrite("sujet=retraites")).toBe(PRESIDENTIAL_COMPARISON_SELECTION_PATH);
    expect(rewrite("page-alice-martin=2")).toBe(PRESIDENTIAL_COMPARISON_SELECTION_PATH);
  });

  it("ne touche à aucune autre adresse", () => {
    expect(
      presidentialComparisonRewritePath(
        `${PRESIDENTIAL_COMPARISON_PATH}/selection`,
        new URLSearchParams("candidat=a")
      )
    ).toBeNull();
  });
});
