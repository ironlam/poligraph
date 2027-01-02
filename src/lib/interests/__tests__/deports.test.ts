import { describe, expect, it } from "vitest";
import {
  deportSourceKey,
  parseAnDeportsHtml,
  parseFrenchDate,
  parseSenatDeportRows,
} from "@/lib/interests/deports";

describe("parseFrenchDate", () => {
  it("reads the formats of both registers", () => {
    expect(parseFrenchDate("16/11/2020")?.toISOString()).toBe("2020-11-16T00:00:00.000Z");
    expect(parseFrenchDate("44972")?.toISOString()).toBe("2023-02-15T00:00:00.000Z");
    expect(parseFrenchDate("30 janvier 2026")?.toISOString()).toBe("2026-01-30T00:00:00.000Z");
    expect(parseFrenchDate("1er février 2025")?.toISOString()).toBe("2025-02-01T00:00:00.000Z");
    expect(parseFrenchDate("31/02/2025")).toBeNull();
  });
});

describe("parseSenatDeportRows", () => {
  it("reads name, proceedings and date, never the duration nor the observations", () => {
    const rows = [
      ["Nom", "Travaux concernés", "Durée", "Observations", "Date"],
      [
        "Mme Jeanne Exemple (Val-de-Marne)",
        "Projet de loi relatif à l'énergie",
        "Jusqu'à la fin du mandat de son conjoint",
        "Fonctions de M. Proche",
        "44972",
      ],
      ["", "", "", "", ""],
    ];
    const [deport, ...rest] = parseSenatDeportRows(rows);
    expect(rest).toEqual([]);
    expect(deport).toMatchObject({
      chamber: "SENAT",
      declaredName: "Jeanne Exemple",
      constituency: "Val-de-Marne",
      target: "Projet de loi relatif à l'énergie",
    });
    expect(JSON.stringify(deport)).not.toMatch(/conjoint|Proche/);
  });
});

describe("parseAnDeportsHtml", () => {
  it("reads the labelled fields and leaves the reason out", () => {
    const html = `<ul><li>
      <h3>M. Jean Exemple</h3>
      <p>Date : 30 janvier 2026</p>
      <p>Cible : Projet de loi de finances pour 2026</p>
      <p>Portée : Présent sans prendre la parole ni voter</p>
      <p>Lecture : Première lecture</p>
      <p>Instance : Séance publique</p>
      <p>Son épouse dirige une entreprise du secteur.</p>
      <a href="/dyn/deports/123">Voir le déport de M. Jean Exemple</a>
    </li></ul>`;
    const [deport] = parseAnDeportsHtml(html);
    expect(deport).toMatchObject({
      chamber: "AN",
      declaredName: "Jean Exemple",
      target: "Projet de loi de finances pour 2026",
      scope: "Présent sans prendre la parole ni voter",
      reading: "Première lecture",
      instance: "Séance publique",
      sourceUrl: "https://www.assemblee-nationale.fr/dyn/deports/123",
    });
    expect(deport?.declaredOn.toISOString()).toBe("2026-01-30T00:00:00.000Z");
    expect(JSON.stringify(deport)).not.toContain("épouse");
  });
});

describe("deportSourceKey", () => {
  it("is stable across accents and spacing", () => {
    const on = new Date("2026-01-30T00:00:00Z");
    expect(
      deportSourceKey({
        chamber: "AN",
        declaredName: "Hélène Dupont",
        declaredOn: on,
        target: "PLF  2026",
      })
    ).toBe(
      deportSourceKey({
        chamber: "AN",
        declaredName: "Helene Dupont",
        declaredOn: on,
        target: "PLF 2026",
      })
    );
  });
});
