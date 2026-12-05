import { describe, expect, it } from "vitest";
import {
  BUDGET_FORECASTS,
  PUBLIC_DEBT,
  PUBLIC_DEBT_COMPONENTS,
  PUBLIC_DEBT_RATIO,
  PUBLIC_DEBT_TOTAL,
  PUBLIC_FINANCE_SOURCES,
} from "@/config/finances-publiques";

const ALL = [PUBLIC_DEBT, PUBLIC_DEBT_RATIO, ...BUDGET_FORECASTS];

describe("chiffres de finances publiques", () => {
  it("donne à chaque chiffre sa période, son auteur et une source officielle datée", () => {
    for (const figure of ALL) {
      expect(figure.period, figure.id).not.toBe("");
      expect(figure.author, figure.id).not.toBe("");
      expect(figure.source.url, figure.id).toMatch(/^https:\/\/www\.(insee|hcfp)\.fr\//);
      expect(figure.source.publishedOn, figure.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(new Set(ALL.map((f) => f.id)).size).toBe(ALL.length);
  });

  it("ne présente jamais une prévision comme un constat", () => {
    for (const figure of BUDGET_FORECASTS) expect(figure.state, figure.id).toBe("PREVISION");
    expect(PUBLIC_DEBT.state).toBe("CONSTATE");
    expect(PUBLIC_DEBT_RATIO.state).toBe("CONSTATE");
  });

  it("répartit la dette en sous-secteurs dont la somme est le total publié, à l'arrondi près", () => {
    const sum = PUBLIC_DEBT_COMPONENTS.reduce((acc, c) => acc + c.amount, 0);
    expect(Math.abs(sum - PUBLIC_DEBT_TOTAL)).toBeLessThanOrEqual(0.2);
    expect(PUBLIC_DEBT.value).toBe("3 595,5 Md€");
  });

  it("liste chaque source utilisée", () => {
    const listed = new Set(PUBLIC_FINANCE_SOURCES.map((s) => s.url));
    for (const figure of ALL) expect(listed.has(figure.source.url), figure.id).toBe(true);
  });
});
