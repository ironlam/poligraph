import { describe, expect, it } from "vitest";
import {
  CITATION_PREFILTER_SQL_PATTERN,
  extractCitedOrganizations,
  normalizeOrganizationName,
} from "@/lib/interests/organization-names";

describe("normalizeOrganizationName", () => {
  it("folds accents, case, apostrophes and the leading article", () => {
    expect(normalizeOrganizationName("La Fédération nationale")).toBe("federation nationale");
    expect(normalizeOrganizationName("l’Union sociale pour l’habitat")).toBe(
      "union sociale pour l'habitat"
    );
    expect(normalizeOrganizationName("  FNSEA ")).toBe("fnsea");
  });
});

describe("extractCitedOrganizations", () => {
  it("reads the AN HTML with numeric entities", () => {
    const html =
      "<p>Cet amendement a &#x00E9;t&#x00E9; travaill&#x00E9; avec la FNSEA, qui souhaite simplifier la proc&#x00E9;dure.</p>";
    const found = extractCitedOrganizations(html);
    expect(found).toHaveLength(1);
    expect(found[0]!.label).toBe("la FNSEA");
    expect(found[0]!.normalized).toBe("fnsea");
    expect(found[0]!.excerpt).toContain("travaillé avec la FNSEA");
  });

  it("accepts the other wordings of the dictionary", () => {
    expect(
      extractCitedOrganizations("<p>Cet amendement est proposé par ESS France.</p>")[0]?.normalized
    ).toBe("ess france");
    expect(
      extractCitedOrganizations(
        "<p>Le présent amendement a été co-construit avec Départements de France afin de clarifier.</p>"
      )[0]?.label
    ).toBe("Départements de France");
  });

  it("keeps an acronym in brackets with the name", () => {
    const [found] = extractCitedOrganizations(
      "<p>Cet amendement a été travaillé avec l'Union sociale pour l'habitat (USH).</p>"
    );
    expect(found?.label).toBe("l'Union sociale pour l'habitat (USH)");
  });

  it("ends the name before a verb introduced by pour, not inside it", () => {
    expect(
      extractCitedOrganizations(
        "<p>Cet amendement est proposé par la Fondation pour la nature pour simplifier la procédure.</p>"
      )[0]?.label
    ).toBe("la Fondation pour la nature");
  });

  it("publishes nothing for a vague or absent name", () => {
    expect(
      extractCitedOrganizations("<p>Cet amendement a été travaillé avec la profession.</p>")
    ).toEqual([]);
    expect(
      extractCitedOrganizations("<p>Cet amendement vise à supprimer l'article 3.</p>")
    ).toEqual([]);
    expect(extractCitedOrganizations(null)).toEqual([]);
  });

  it("gives one candidate per organisation", () => {
    const html =
      "<p>Cet amendement a été travaillé avec la FNSEA. Cet amendement de repli est proposé par la FNSEA.</p>";
    expect(extractCitedOrganizations(html)).toHaveLength(1);
  });
});

describe("CITATION_PREFILTER_SQL_PATTERN", () => {
  // The SQL runs it with ~* (POSIX, case-insensitive); this subset behaves the same in JS.
  const prefilter = new RegExp(CITATION_PREFILTER_SQL_PATTERN, "i");
  it.each([
    "<p>Cet amendement a été travaillé avec la FNSEA.</p>",
    "<p>Cet amendement a &#x00E9;t&#x00E9; travaill&#x00E9; avec la FNSEA.</p>",
    "<p>Cet amendement a &#233;t&#233; travaill&#233; avec la FNSEA.</p>",
    "<p>Cet amendement a &eacute;t&eacute; r&eacute;dig&eacute; avec ESS France.</p>",
    "<p>Cet&nbsp;amendement&nbsp;est&nbsp;propos&#233;&nbsp;par ESS France.</p>",
    "<p>Le présent amendement a été élaboré avec Régions de France.</p>",
  ])("keeps every encoding the extractor reads: %s", (html) => {
    expect(prefilter.test(html)).toBe(true);
    expect(extractCitedOrganizations(html)).toHaveLength(1);
  });
});
