import { afterEach, describe, expect, it, vi } from "vitest";
import type { AffairCardInput } from "@/lib/affairs/share-card";
import { CARD_INNER, CARD_MARGIN } from "./card-canvas";
import { drawAffairCard } from "./draw-affair-card";

const input: AffairCardInput = {
  certainty: "PRONONCE",
  certaintyLabel: "Condamnation non définitive",
  stepLabel: "Condamnation en appel",
  title: "Affaire d'exemple",
  roleLabel: "Personne condamnée, décision non définitive",
  fullName: "Camille Exemple",
  partyAtTime: null,
  notice: "Décision non définitive. La présomption d'innocence s'applique.",
  sentence: null,
  categoryLabel: "Autre",
  sourceCount: 2,
};

function recordingContext() {
  const text: { text: string; font: string; x: number; width: number }[] = [];
  const ctx = {
    font: "",
    ...Object.fromEntries(
      [
        "save",
        "restore",
        "translate",
        "scale",
        "stroke",
        "fill",
        "fillRect",
        "beginPath",
        "moveTo",
        "lineTo",
        "arcTo",
        "closePath",
      ].map((method) => [method, vi.fn()])
    ),
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    // Model the wider bold glyphs that caused the exported sentence to cross the padding.
    measureText(value: string) {
      const size = Number(this.font.match(/(\d+)px/)?.[1] ?? 27);
      return { width: value.length * size * (this.font.startsWith("700 ") ? 0.6 : 0.45) };
    },
    fillText(value: string, x: number) {
      text.push({ text: value, font: this.font, x, width: this.measureText(value).width });
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, text };
}

afterEach(() => vi.unstubAllGlobals());

describe("drawAffairCard", () => {
  it.each([
    "Culpabilité confirmée en appel le 30 novembre 2026 ; peines d'appel non encore documentées.",
    "Une peine détaillée comportant plusieurs sanctions complémentaires et modalités d'exécution. ".repeat(
      8
    ),
    null,
  ])("keeps notice and sentence inside both box paddings (%s)", (sentence) => {
    vi.stubGlobal("Path2D", class {});
    const { ctx, text } = recordingContext();
    drawAffairCard(
      ctx,
      { ...input, sentence },
      { body: "Body", display: "Display" },
      "30 novembre 2026"
    );

    const boxText = text.filter((line) => line.font.includes("27px"));
    expect(boxText.length).toBeGreaterThan(0);
    for (const line of boxText) {
      expect(line.x).toBeGreaterThanOrEqual(CARD_MARGIN + 30);
      expect(line.x + line.width).toBeLessThanOrEqual(CARD_MARGIN + CARD_INNER - 30);
    }
    const sentenceLines = boxText.filter((line) => line.font.startsWith("700 "));
    expect(sentenceLines.length).toBeLessThanOrEqual(3);
    if (sentence) expect(sentenceLines[0]?.text).toMatch(/^Peine prononcée :/);
    else expect(sentenceLines).toHaveLength(0);
    if (sentence && sentence.length > 500) expect(sentenceLines.at(-1)?.text).toMatch(/…$/);
  });
});
