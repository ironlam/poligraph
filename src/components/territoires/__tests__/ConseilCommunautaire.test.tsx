import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import type { ConseilBlock } from "@/lib/data/territoires";
import { ConseilCommunautaire } from "../ConseilCommunautaire";

// Invented members, shaped as the register lists them.
const membre = (lastName: string, functionLabel: string | null, commune = "Brest") => ({
  lastName,
  firstName: "Camille",
  subdivisionLabel: commune,
  functionLabel,
});

const conseil: ConseilBlock = {
  state: "DISPONIBLE",
  recordedCount: 4,
  membres: [
    membre("EXEMPLE", "Président du conseil communautaire"),
    membre("PREMIER", "1er Vice-président du conseil communautaire", "Guipavas"),
    membre("SECOND", "2eme Vice-président du conseil communautaire"),
    membre("MEMBRE", null, "Plouzané"),
  ],
  registerDate: "2026-11-20",
  source: { label: "Répertoire national des élus, ministère de l'Intérieur", url: null },
};

describe("ConseilCommunautaire", () => {
  it("nomme la présidence et les vice-présidences par rang, sans lien vers une fiche", () => {
    const { container } = render(<ConseilCommunautaire conseil={conseil} />);
    const text = container.textContent ?? "";
    expect(text).toContain("Camille EXEMPLE");
    expect(text).toContain("siège au titre de la commune de Brest");
    expect([...container.querySelectorAll("ol li")].map((li) => li.textContent)).toEqual([
      "Rang 1Camille PREMIER",
      "Rang 2Camille SECOND",
    ]);
    expect(container.querySelector("a[href^='/politiques']")).toBeNull();
  });

  it("dit que la composition manque au registre, sans inventer de président", () => {
    const { container } = render(
      <ConseilCommunautaire
        conseil={{ ...conseil, state: "NON_ETABLI", recordedCount: 0, membres: [] }}
      />
    );
    expect(container.textContent).toContain("ne figure pas dans le répertoire national des élus");
    expect(container.textContent).not.toContain("Présidence");
  });
});
