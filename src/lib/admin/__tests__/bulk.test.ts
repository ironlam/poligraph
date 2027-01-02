import { describe, expect, it } from "vitest";
import { BULK_MAX, bulkIdsSchema, pluralize } from "../bulk";

describe("bulkIdsSchema", () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `id${i}`);

  it("accepts exactly BULK_MAX ids and refuses one more", () => {
    expect(bulkIdsSchema.safeParse(ids(BULK_MAX)).success).toBe(true);
    expect(bulkIdsSchema.safeParse(ids(BULK_MAX + 1)).success).toBe(false);
  });

  it("refuses an empty or duplicated selection", () => {
    expect(bulkIdsSchema.safeParse([]).success).toBe(false);
    expect(bulkIdsSchema.safeParse(["a", "a"]).success).toBe(false);
  });
});

describe("pluralize", () => {
  it("agrees in number", () => {
    expect(pluralize(1, "entrée publiée", "entrées publiées")).toBe("1 entrée publiée");
    expect(pluralize(3, "entrée publiée", "entrées publiées")).toBe("3 entrées publiées");
  });
});
