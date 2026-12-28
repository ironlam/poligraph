import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ElectionAnnuleeNotice } from "../ElectionAnnuleeNotice";

const base = {
  electionLabel: "Municipales 2026",
  juridiction: "Tribunal administratif de Lille",
  decisionDate: "2026-09-22",
  definitive: true,
  partielle: "2026-12-06",
  source: { label: "Préfecture du Pas-de-Calais", url: "https://www.pas-de-calais.gouv.fr/x" },
};

describe("ElectionAnnuleeNotice", () => {
  it("dit la décision, la partielle et la source", () => {
    const html = renderToStaticMarkup(<ElectionAnnuleeNotice annulation={base} />);
    expect(html).toContain("élection annulée le 22 septembre 2026");
    expect(html).toContain("Tribunal administratif de Lille");
    expect(html).toContain("Élection partielle : 6 décembre 2026.");
    expect(html).toContain('href="https://www.pas-de-calais.gouv.fr/x"');
    expect(html).not.toContain("pas définitive");
  });

  it("signale une décision non définitive, sans rien en conclure", () => {
    const html = renderToStaticMarkup(
      <ElectionAnnuleeNotice annulation={{ ...base, definitive: false, partielle: null }} />
    );
    expect(html).toContain("Cette décision n&#x27;est pas définitive.");
    expect(html).not.toContain("ne décrivent plus");
    expect(html).not.toContain("partielle");
  });
});
