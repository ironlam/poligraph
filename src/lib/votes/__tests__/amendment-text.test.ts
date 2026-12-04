import { describe, expect, it } from "vitest";
import {
  anAmendmentUrl,
  articleFateCounts,
  boundedDispositif,
  DISPOSITIF_MAX_CHARS,
  exposeExcerpt,
  htmlParagraphs,
  parseSignatories,
} from "../amendment-text";

// Amendement n° 72 (PPL forêts, PIONANR5L17BTC3533), as stored from the AN.
const DISPOSITIF_72 =
  '<p style="text-align: justify;">&#x00C0;&nbsp;l&#x2019;alin&#x00E9;a&nbsp;17, substituer aux mots&nbsp;:&nbsp;</p><p style="text-align: justify;">&#x00AB;&nbsp;30 m&#x00E8;tres&nbsp;&#x00BB;&nbsp;</p><p style="text-align: justify;">les mots&nbsp;:&nbsp;</p><p style="text-align: justify;">&#x00AB;&nbsp;35 m&#x00E8;tres&nbsp;&#x00BB;.</p>';
const EXPOSE_72 =
  "<p>Une pente de 30 % est courante et n'emp&#x00EA;che pas d'exploiter dans de bonnes conditions. Un seuil plus &#x00E9;lev&#x00E9; cible les situations o&#x00F9; l'intervention soul&#x00E8;ve r&#x00E9;ellement un risque pour les sols et la s&#x00E9;curit&#x00E9; des op&#x00E9;rateurs. Pour ces raisons, le Rassemblement national propose de relever le seuil de pente de 30 % de cette proposition de loi, qui privil&#x00E9;gie la multiplication des contraintes administratives &#x00E0; une approche pragmatique, fond&#x00E9;e sur l'accompagnement des propri&#x00E9;taires forestiers et la gestion durable de nos massifs.</p>";

describe("htmlParagraphs", () => {
  it("turns the n° 72 dispositif into its four paragraphs, entities decoded", () => {
    expect(htmlParagraphs(DISPOSITIF_72)).toEqual([
      "À l’alinéa 17, substituer aux mots :",
      "« 30 mètres »",
      "les mots :",
      "« 35 mètres ».",
    ]);
  });

  it("keeps the source text even when it differs from the exposé (30 mètres vs pente de 30 %)", () => {
    const text = htmlParagraphs(DISPOSITIF_72).join(" ");
    expect(text).toContain("30 mètres");
    expect(text).not.toContain("%");
  });

  it("drops inline tags without welding words, splits on br", () => {
    expect(htmlParagraphs("<p>Au 1<sup>er</sup> alinéa<br/>de l'<i>article</i> 3</p>")).toEqual([
      "Au 1er alinéa",
      "de l'article 3",
    ]);
  });

  it("returns plain text for markup: a script tag survives only as text, never as HTML", () => {
    const out = htmlParagraphs('<p>a<script>alert(1)</script></p><p onclick="x()">b</p>');
    expect(out).toEqual(["a", "b"]);
  });

  it("keeps a comparison operator that a blanket tag regex would eat", () => {
    expect(htmlParagraphs("<p>déficit < 3 % et croissance > 2 %</p>")).toEqual([
      "déficit < 3 % et croissance > 2 %",
    ]);
  });

  it("handles null and empty", () => {
    expect(htmlParagraphs(null)).toEqual([]);
    expect(htmlParagraphs("<p> </p><p>&nbsp;</p>")).toEqual([]);
  });
});

describe("boundedDispositif", () => {
  it("shows a short dispositif whole", () => {
    expect(boundedDispositif(DISPOSITIF_72)).toEqual({
      paragraphs: htmlParagraphs(DISPOSITIF_72),
      truncated: false,
      hasTable: false,
    });
  });

  it("stops on a whole paragraph past the cap", () => {
    const para = `<p>${"x".repeat(600)}</p>`;
    const r = boundedDispositif(para.repeat(5));
    expect(r.truncated).toBe(true);
    expect(r.paragraphs).toHaveLength(2);
    expect(r.paragraphs.join("").length).toBeLessThanOrEqual(DISPOSITIF_MAX_CHARS);
  });

  it("keeps a single paragraph longer than the cap rather than showing nothing", () => {
    const r = boundedDispositif(`<p>${"x".repeat(2000)}</p><p>suite</p>`);
    expect(r.paragraphs).toHaveLength(1);
    expect(r.truncated).toBe(true);
  });

  it("stops before a table and flags it", () => {
    const r = boundedDispositif(
      "<p>Rédiger ainsi l'état B :</p><table><tr><td>Mission</td><td>100</td></tr></table><p>après</p>"
    );
    expect(r).toEqual({
      paragraphs: ["Rédiger ainsi l'état B :"],
      truncated: true,
      hasTable: true,
    });
  });
});

describe("exposeExcerpt", () => {
  it("keeps whole sentences of the n° 72 exposé and marks the cut", () => {
    const r = exposeExcerpt(EXPOSE_72)!;
    expect(r.truncated).toBe(true);
    expect(r.text).toBe(
      "Une pente de 30 % est courante et n'empêche pas d'exploiter dans de bonnes conditions. Un seuil plus élevé cible les situations où l'intervention soulève réellement un risque pour les sols et la sécurité des opérateurs."
    );
  });

  it("returns a short exposé whole", () => {
    expect(exposeExcerpt("<p>Amendement de précision.</p>")).toEqual({
      text: "Amendement de précision.",
      truncated: false,
    });
  });

  it("cuts a single overlong sentence on a word", () => {
    const r = exposeExcerpt(`<p>${"mot ".repeat(200)}fin.</p>`)!;
    expect(r.truncated).toBe(true);
    expect(r.text.endsWith("mot")).toBe(true);
    expect(r.text.length).toBeLessThanOrEqual(420);
  });

  it("returns null without text", () => {
    expect(exposeExcerpt(null)).toBeNull();
  });
});

describe("parseSignatories", () => {
  it("counts the co-signatories of a long list", () => {
    expect(
      parseSignatories("Mme Florence Goulet, Mme Auzanot, M. Allisio, M. Amblard et M. Weber")
    ).toEqual({ first: "Mme Florence Goulet", cosignatories: 4, groupMembers: null });
  });

  it("reads « et les membres du groupe » as the AN writes it", () => {
    expect(parseSignatories("M. Allisio et les membres du groupe Rassemblement National")).toEqual({
      first: "M. Allisio",
      cosignatories: 0,
      groupMembers: "les membres du groupe Rassemblement National",
    });
    expect(
      parseSignatories(
        "M. Bloch, M. Valentin, M. Chaix et les membres du groupe Union des droites pour la République"
      )
    ).toEqual({
      first: "M. Bloch",
      cosignatories: 2,
      groupMembers: "les membres du groupe Union des droites pour la République",
    });
  });

  it("keeps a rapporteur's qualifier whole, including its own commas and « et »", () => {
    expect(
      parseSignatories("M. Cazenave, rapporteur au nom de la commission des affaires économiques")
    ).toEqual({
      first: "M. Cazenave, rapporteur au nom de la commission des affaires économiques",
      cosignatories: 0,
      groupMembers: null,
    });
    expect(
      parseSignatories(
        "Mme Givernet, rapporteure pour avis au nom de la commission du développement durable et de l'aménagement du territoire"
      )?.cosignatories
    ).toBe(0);
    expect(
      parseSignatories(
        "M. Juvin, rapporteur général au nom de la commission des finances et M. Bouloux"
      )
    ).toEqual({
      first: "M. Juvin, rapporteur général au nom de la commission des finances",
      cosignatories: 1,
      groupMembers: null,
    });
  });

  it("names the Government", () => {
    expect(parseSignatories("le Gouvernement")).toEqual({
      first: "Le Gouvernement",
      cosignatories: 0,
      groupMembers: null,
    });
  });

  it("returns null without author", () => {
    expect(parseSignatories(null)).toBeNull();
    expect(parseSignatories("  ")).toBeNull();
  });
});

describe("anAmendmentUrl", () => {
  it("builds the uid URL, which resolves numbers like I-822", () => {
    expect(anAmendmentUrl(17, "AMANR5L17PO838901B1906P1D1N000822")).toBe(
      "https://www.assemblee-nationale.fr/dyn/17/amendements/AMANR5L17PO838901B1906P1D1N000822"
    );
  });

  it("refuses anything that is not an AN uid", () => {
    expect(anAmendmentUrl(17, "../../admin")).toBeNull();
    expect(anAmendmentUrl(17, "SENAT-123")).toBeNull();
  });
});

describe("articleFateCounts", () => {
  it("orders fates, drops empty ones and labels DEPOSE as « sans sort enregistré »", () => {
    const r = articleFateCounts([
      { status: "DEPOSE", count: 138 },
      { status: "REJETE", count: 36 },
      { status: "ADOPTE", count: 8 },
      { status: "TOMBE", count: 19 },
    ]);
    expect(r.total).toBe(201);
    expect(r.counts.map((c) => c.status)).toEqual(["ADOPTE", "REJETE", "TOMBE", "DEPOSE"]);
    expect(r.ariaLabel).toBe(
      "201 amendements déposés sur cet article : 8 adoptés, 36 rejetés, 19 tombés, 138 sans sort enregistré."
    );
    expect(r.ariaLabel).not.toMatch(/examin/);
  });

  it("uses the singular for one amendment", () => {
    expect(articleFateCounts([{ status: "ADOPTE", count: 1 }]).ariaLabel).toBe(
      "1 amendement déposé sur cet article : 1 adopté."
    );
  });
});
