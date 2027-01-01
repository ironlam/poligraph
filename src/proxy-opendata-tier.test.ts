import { describe, expect, it } from "vitest";
import { getRateLimitTier } from "./proxy";
import { OPEN_DATA_FILES } from "@/lib/api/open-data-files";

describe("quota des fichiers publiés sur data.gouv.fr", () => {
  it.each(OPEN_DATA_FILES)("$path$search a son propre quota", ({ path, search }) => {
    expect(getRateLimitTier(path, search)).toBe("opendata");
  });

  it("garde le quota des exports pour toute autre forme de l'adresse", () => {
    expect(getRateLimitTier("/api/export/votes")).toBe("export");
    expect(getRateLimitTier("/api/export/votes", "?limit=10000")).toBe("export");
    expect(getRateLimitTier("/api/export/votes", "?limit=50000&chamber=AN")).toBe("export");
    expect(getRateLimitTier("/api/export/votes", "?LIMIT=50000")).toBe("export");
    expect(getRateLimitTier("/api/export/identifiants", "?x=1")).toBe("export");
    expect(getRateLimitTier("/api/export/identifiants/")).toBe("export");
  });

  it("laisse les autres exports au quota des exports", () => {
    expect(getRateLimitTier("/api/export/affaires")).toBe("export");
    expect(getRateLimitTier("/api/export/politiques")).toBe("export");
    expect(getRateLimitTier("/api/export/gouvernements/gouvernement-lecornu")).toBe("export");
  });
});
