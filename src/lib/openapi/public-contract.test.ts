import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { openapiSpec } from "@/lib/openapi";
import type { PublicPresidentialMeasure } from "@/lib/data/measures";
import { DATA_REUSE_TERMS_PATH } from "@/config/site";

function asObject(value: unknown): Record<string, unknown> {
  expect(value).toBeTypeOf("object");
  expect(value).not.toBeNull();
  return value as Record<string, unknown>;
}

function at(value: unknown, ...path: string[]): unknown {
  return path.reduce<unknown>((current, key) => asObject(current)[key], value);
}

describe("contrat OpenAPI MCP-01", () => {
  it("documente en date-time les Date Prisma sérialisées sans transformation", async () => {
    const timestamp = new Date("2026-08-16T12:34:56.789Z");
    const payload = await NextResponse.json({ timestamp }).json();
    expect(payload.timestamp).toBe("2026-08-16T12:34:56.789Z");

    const fields = [
      ["Politician", "birthDate"],
      ["Mandate", "startDate"],
      ["Source", "publishedAt"],
      ["Affair", "factsDate"],
      ["Scrutin", "votingDate"],
      ["Party", "foundedDate"],
      ["ElectionSummary", "round1Date"],
      ["ElectionDetails", "registrationDeadline"],
    ] as const;

    for (const [schema, property] of fields) {
      expect(
        at(openapiSpec, "components", "schemas", schema, "properties", property)
      ).toMatchObject({ type: "string", format: "date-time" });
    }
  });

  it("déclare nullable la relation partyAtTime réellement exposée sans inventer partyAtTimeId", () => {
    const affairProperties = asObject(
      at(openapiSpec, "components", "schemas", "Affair", "properties")
    );

    expect(affairProperties).not.toHaveProperty("partyAtTimeId");
    expect(affairProperties.partyAtTime).toMatchObject({
      nullable: true,
      allOf: [{ $ref: "#/components/schemas/PartySummary" }],
    });
  });

  it("publie un composant FactCheck fidèle au runtime et le relie aux réponses JSON", () => {
    const factCheckProperties = asObject(
      at(openapiSpec, "components", "schemas", "FactCheck", "properties")
    );

    expect(Object.keys(factCheckProperties)).toEqual([
      "id",
      "poligraphId",
      "slug",
      "claimText",
      "claimant",
      "title",
      "verdict",
      "verdictRating",
      "source",
      "sourceUrl",
      "publishedAt",
      "claimDate",
      "politicians",
    ]);
    expect(factCheckProperties.publishedAt).toMatchObject({
      type: "string",
      format: "date-time",
    });
    expect(factCheckProperties.claimDate).toMatchObject({
      type: "string",
      format: "date-time",
      nullable: true,
    });

    expect(
      at(
        openapiSpec,
        "paths",
        "/api/factchecks",
        "get",
        "responses",
        "200",
        "content",
        "application/json",
        "schema",
        "properties",
        "data",
        "items",
        "$ref"
      )
    ).toBe("#/components/schemas/FactCheck");
    expect(
      at(
        openapiSpec,
        "paths",
        "/api/politiques/{slug}/factchecks",
        "get",
        "responses",
        "200",
        "content",
        "application/json",
        "schema",
        "properties",
        "factchecks",
        "items",
        "$ref"
      )
    ).toBe("#/components/schemas/FactCheck");
  });

  it("conserve les identifiants Prisma documentés au format CUID", () => {
    for (const schema of ["Politician", "Affair", "FactCheck", "Party", "ElectionDetails"]) {
      expect(at(openapiSpec, "components", "schemas", schema, "properties", "id")).toMatchObject({
        type: "string",
        format: "cuid",
      });
    }
  });

  it("documente le poligraphId juste après l'id de chaque entité citable", () => {
    const expectedPrefix: Record<string, string> = {
      PoliticianSummary: "PG",
      Politician: "PG",
      PoliticianDetails: "PG",
      CurrentParty: "PT",
      Mandate: "MA",
      MandateSummary: "MA",
      Affair: "AF",
      FactCheck: "FC",
      Scrutin: "SC",
      Party: "PT",
      PartyDetails: "PT",
      ElectionSummary: "EL",
      ElectionDetails: "EL",
    };
    for (const [schema, prefix] of Object.entries(expectedPrefix)) {
      const properties = asObject(at(openapiSpec, "components", "schemas", schema, "properties"));
      expect(Object.keys(properties).slice(0, 2), schema).toEqual(["id", "poligraphId"]);
      expect(properties.poligraphId, schema).toMatchObject({ type: "string", nullable: true });
      expect(String(asObject(properties.poligraphId).example), schema).toMatch(
        new RegExp(`^${prefix}-\\d{6}$`)
      );
    }
  });

  it("documente l'endpoint des mesures avec les champs exacts du type public", () => {
    // Typed literal: a field added to or removed from the runtime type breaks the typecheck here,
    // a field missing from the schema breaks the assertion below.
    const runtimeShape: Record<keyof PublicPresidentialMeasure, true> = {
      measureId: true,
      slug: true,
      publicUrl: true,
      publishedRevisionId: true,
      text: true,
      precision: true,
      theme: true,
      attribution: true,
      candidacy: true,
      sources: true,
      subtopics: true,
      withdrawal: true,
    };
    const schemaProperties = asObject(
      at(openapiSpec, "components", "schemas", "PresidentialMeasure", "properties")
    );
    expect(Object.keys(schemaProperties).sort()).toEqual(Object.keys(runtimeShape).sort());

    const operation = at(openapiSpec, "paths", "/api/elections/{slug}/measures", "get");
    const parameterNames = (at(operation, "parameters") as Array<{ name: string }>).map(
      (parameter) => parameter.name
    );
    expect(parameterNames).toEqual([
      "slug",
      "candidateSlug",
      "theme",
      "includeWithdrawn",
      "page",
      "limit",
    ]);
    expect(
      at(
        operation,
        "responses",
        "200",
        "content",
        "application/json",
        "schema",
        "properties",
        "data",
        "items",
        "$ref"
      )
    ).toBe("#/components/schemas/PresidentialMeasure");
  });

  it("renvoie aux conditions de réutilisation des données, pas à la licence du code", () => {
    expect(String(at(openapiSpec, "info", "license", "url")).endsWith(DATA_REUSE_TERMS_PATH)).toBe(
      true
    );
  });
});
