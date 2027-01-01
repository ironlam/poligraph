import { describe, expect, it } from "vitest";
import { withPoligraphId } from "@/lib/api/poligraph-id";

describe("withPoligraphId", () => {
  it("renomme publicId en poligraphId et le place juste après id", () => {
    const result = withPoligraphId({ slug: "olivier-faure", id: "cuid_1", publicId: "PG-000062" });

    expect(result).toEqual({ id: "cuid_1", poligraphId: "PG-000062", slug: "olivier-faure" });
    expect(Object.keys(result)).toEqual(["id", "poligraphId", "slug"]);
    expect(result).not.toHaveProperty("publicId");
  });

  it("garde null quand l'entité n'a pas encore d'identifiant public", () => {
    expect(withPoligraphId({ id: "cuid_2", publicId: null })).toEqual({
      id: "cuid_2",
      poligraphId: null,
    });
  });
});
