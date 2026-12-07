import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));

import { FACTCHECK_SOURCE_SILENCE_DAYS } from "@/config/factcheck-feeds";
import { FACTCHECK_ALLOWED_SOURCES } from "@/config/labels";
import { buildSourceFreshness } from "@/lib/factchecks/source-freshness";
import { canPublishFactCheck, isPendingVerdict } from "@/lib/factchecks/pending-verdict";

const now = new Date("2026-12-07T09:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

describe("buildSourceFreshness", () => {
  it("donne une ligne par rédaction autorisée, même sans rien en base", () => {
    const lines = buildSourceFreshness([], now);
    expect(lines.map((line) => line.source).sort()).toEqual([...FACTCHECK_ALLOWED_SOURCES].sort());
    expect(lines.every((line) => line.silent && line.lastItemAt === null)).toBe(true);
  });

  it("signale une rédaction silencieuse au-delà du seuil, pas à sa limite", () => {
    const lines = buildSourceFreshness(
      [
        { source: "TF1 Info", count: 3, lastItemAt: daysAgo(FACTCHECK_SOURCE_SILENCE_DAYS) },
        { source: "Le Monde", count: 78, lastItemAt: daysAgo(FACTCHECK_SOURCE_SILENCE_DAYS + 1) },
      ],
      now
    );
    const tf1 = lines.find((line) => line.source === "TF1 Info")!;
    const leMonde = lines.find((line) => line.source === "Le Monde")!;
    expect(tf1).toMatchObject({ count: 3, daysSilent: FACTCHECK_SOURCE_SILENCE_DAYS });
    expect(tf1.silent).toBe(false);
    expect(leMonde.silent).toBe(true);
  });

  it("classe la plus récente en tête et les rédactions sans rien en dernier", () => {
    const lines = buildSourceFreshness(
      [
        { source: "Libération", count: 17, lastItemAt: daysAgo(900) },
        { source: "Franceinfo", count: 129, lastItemAt: daysAgo(2) },
      ],
      now
    );
    expect(lines[0]!.source).toBe("Franceinfo");
    expect(lines[1]!.source).toBe("Libération");
    expect(lines.at(-1)!.lastItemAt).toBeNull();
  });

  it("ignore une source hors liste", () => {
    const lines = buildSourceFreshness(
      [{ source: "Snopes", count: 4, lastItemAt: daysAgo(1) }],
      now
    );
    expect(lines.some((line) => line.source === "Snopes")).toBe(false);
  });
});

describe("verdict en attente", () => {
  it("reconnaît un fact-check lu par flux, sans verdict de la rédaction", () => {
    expect(isPendingVerdict({ verdict: "" })).toBe(true);
    expect(isPendingVerdict({ verdict: "  " })).toBe(true);
    expect(isPendingVerdict({ verdict: "Faux" })).toBe(false);
  });

  it("refuse la publication sans verdict et laisse passer tout autre statut", () => {
    expect(canPublishFactCheck({ verdict: "" }, "PUBLISHED")).toBe(false);
    expect(canPublishFactCheck({ verdict: "" }, "REJECTED")).toBe(true);
    expect(canPublishFactCheck({ verdict: "Trompeur" }, "PUBLISHED")).toBe(true);
  });
});
