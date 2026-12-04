import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { SourceVerdict } from "@/components/factchecks/SourceVerdict";

describe("SourceVerdict", () => {
  it("attribue le verdict d'origine à la rédaction", () => {
    const { container } = render(<SourceVerdict source="TF1 Info" verdict="En partie vrai" />);
    expect(container.textContent).toBe("Verdict de TF1 Info : «\u00a0En partie vrai\u00a0»");
  });

  it("garde une formulation neutre quand la rédaction est inconnue", () => {
    const { container } = render(<SourceVerdict source=" " verdict="Faux" />);
    expect(container.textContent).toBe("Verdict d'origine : «\u00a0Faux\u00a0»");
  });

  it("n'affiche rien sans verdict d'origine", () => {
    const { container } = render(<SourceVerdict source="AFP Factuel" verdict="  " />);
    expect(container).toBeEmptyDOMElement();
  });

  it("se tait quand la formulation reprend notre libellé", () => {
    const { container } = render(
      <SourceVerdict source="TF1 Info" verdict="Plutôt  faux." ratingLabel="Plutôt faux" />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("s'affiche quand la formulation diffère de notre libellé", () => {
    const { container } = render(
      <SourceVerdict
        source="Libération"
        verdict="C'est plus compliqué"
        ratingLabel="Invérifiable"
      />
    );
    expect(container.textContent).toBe(
      "Verdict de Libération : «\u00a0C'est plus compliqué\u00a0»"
    );
  });
});
