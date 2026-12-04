import { describe, it, expect } from "vitest";
import { sourceFilterOptions } from "@/components/factchecks/factchecks-filter-options";

describe("sourceFilterOptions", () => {
  it("ouvre sur toutes les rédactions puis chaque rédaction avec son effectif", () => {
    expect(sourceFilterOptions([{ name: "AFP Factuel", count: 3 }])).toEqual([
      { value: "", label: "Toutes les rédactions" },
      { value: "AFP Factuel", label: "AFP Factuel (3)" },
    ]);
  });
});
