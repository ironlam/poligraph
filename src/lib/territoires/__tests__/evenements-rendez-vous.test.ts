import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseEvenementPayload, phraseEvenement } from "../evenements";

const payload = (over = {}) => ({
  nom: "Jean Exemple",
  forme: "REUNION_PUBLIQUE",
  lieu: "Le Havre",
  confirme: false,
  ...over,
});
const phrase = (over = {}) =>
  phraseEvenement(parseEvenementPayload("RENDEZ_VOUS_CANDIDAT", payload(over))!);

describe("RENDEZ_VOUS_CANDIDAT", () => {
  it("dit une annonce tant que rien ne confirme, jamais une tenue", () => {
    expect(phrase()).toBe(
      "Jean Exemple : réunion publique annoncée sur le site de sa campagne (Le Havre)."
    );
    expect(phrase({ forme: "MEETING" })).toBe(
      "Jean Exemple : meeting annoncé sur le site de sa campagne (Le Havre)."
    );
    expect(phrase({ forme: "DEPLACEMENT" })).toBe(
      "Jean Exemple : déplacement annoncé sur le site de sa campagne (Le Havre)."
    );
  });

  it("dit une tenue une fois confirmé", () => {
    expect(phrase({ confirme: true })).toBe("Jean Exemple : réunion publique tenue (Le Havre).");
    expect(phrase({ confirme: true, forme: "MEETING" })).toBe(
      "Jean Exemple : meeting tenu (Le Havre)."
    );
    expect(phrase({ confirme: true, forme: "DEPLACEMENT" })).toBe(
      "Jean Exemple : déplacement effectué (Le Havre)."
    );
  });

  it("ne s'accorde ni avec la personne ni avec le lieu", () => {
    for (const p of [phrase(), phrase({ confirme: true })]) {
      expect(p).not.toMatch(/candidat|candidate| à | au | aux /);
    }
  });

  it("refuse une forme hors liste, un champ en trop et un champ manquant", () => {
    const lu = (over: object) =>
      parseEvenementPayload("RENDEZ_VOUS_CANDIDAT", { ...payload(), ...over });
    expect(lu({})).not.toBeNull();
    expect(lu({ forme: "DINER" })).toBeNull();
    expect(lu({ parti: "X" })).toBeNull();
    expect(lu({ confirme: undefined })).toBeNull();
    expect(lu({ lieu: " " })).toBeNull();
  });
});

describe("migration de la colonne candidacyId", () => {
  const sql = readFileSync(
    join(process.cwd(), "prisma/migrations/manual/2026-12-02-territoire-evenement-candidature.sql"),
    "utf8"
  );
  const schema = readFileSync(join(process.cwd(), "prisma/schema.prisma"), "utf8");

  it("ajoute une colonne facultative, sa clé étrangère et son index, sous les noms que Prisma attend", () => {
    expect(sql).toMatch(/ADD COLUMN "candidacyId" TEXT;/);
    expect(sql).toMatch(
      /CONSTRAINT "TerritoireEvenement_candidacyId_fkey"\s+FOREIGN KEY \("candidacyId"\) REFERENCES "Candidacy"\("id"\)\s+ON DELETE CASCADE ON UPDATE CASCADE/
    );
    expect(sql).toMatch(
      /CREATE INDEX "TerritoireEvenement_candidacyId_status_occurredOn_idx"\s+ON "TerritoireEvenement" \("candidacyId", "status", "occurredOn"\)/
    );
  });

  it("ne touche à aucune ligne existante", () => {
    const instructions = sql
      .replace(/^--.*$/gm, "")
      .split(";")
      .map((i) => i.trim())
      .filter(Boolean);
    expect(instructions).toHaveLength(3);
    for (const instruction of instructions) {
      expect(instruction).toMatch(/^(ALTER TABLE "TerritoireEvenement"\s+ADD |CREATE INDEX )/);
      expect(instruction).not.toMatch(/NOT NULL|DEFAULT/);
    }
  });

  it("correspond à ce que le schéma déclare", () => {
    const modele = schema.slice(schema.indexOf("model TerritoireEvenement {"));
    const corps = modele.slice(0, modele.indexOf("\n}"));
    expect(corps).toMatch(/candidacyId\s+String\?/);
    expect(corps).toMatch(/onDelete: Cascade/);
    expect(corps).toContain("@@index([candidacyId, status, occurredOn])");
  });
});
