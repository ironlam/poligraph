import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { IndividualVotes, type IndividualVoter } from "../IndividualVotes";

const voters = (n: number, prefix: string): IndividualVoter[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${prefix}${i}`,
    slug: `${prefix}-${i}`,
    fullName: `Élu ${prefix}${String(i).padStart(2, "0")}`,
    lastName: `${prefix}${String(i).padStart(2, "0")}`,
    affiliation: null,
  }));

describe("IndividualVotes", () => {
  it("shows a position of 12 names whole, without a fold", () => {
    const { container } = render(<IndividualVotes byPosition={{ POUR: voters(12, "p") }} />);
    expect(container.querySelectorAll("details")).toHaveLength(0);
    expect(container.querySelectorAll('a[href^="/politiques/p-"]')).toHaveLength(12);
  });

  it("folds a position of 13 names after 8, every name still in the page", () => {
    const { container } = render(<IndividualVotes byPosition={{ CONTRE: voters(13, "c") }} />);
    const details = container.querySelectorAll("details");
    expect(details).toHaveLength(1);
    expect(details[0]!.querySelectorAll("a")).toHaveLength(5);
    expect(details[0]!.textContent).toContain("Voir les 5 autres");
    expect(container.querySelectorAll('a[href^="/politiques/c-"]')).toHaveLength(13);
  });

  it("sorts by last name and says when a position has nobody", () => {
    const { container, getAllByText } = render(
      <IndividualVotes byPosition={{ POUR: [...voters(3, "p")].reverse() }} />
    );
    const names = [...container.querySelectorAll('a[href^="/politiques/p-"]')].map(
      (a) => a.textContent
    );
    expect(names).toEqual(["Élu p00", "Élu p01", "Élu p02"]);
    expect(getAllByText("Aucun vote enregistré")).toHaveLength(3);
  });
});
