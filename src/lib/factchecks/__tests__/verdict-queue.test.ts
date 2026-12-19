import { describe, expect, it } from "vitest";
import {
  orderVerdictQueue,
  pendingByPolitician,
  type VerdictQueueEntry,
} from "@/lib/factchecks/verdict-queue";

function entry(id: string, day: string, politicianIds: string[]): VerdictQueueEntry {
  return { id, publishedAt: new Date(`${day}T12:00:00Z`), politicianIds };
}

const QUEUE = [
  entry("recent-a", "2026-12-14", ["a"]),
  entry("old-b", "2026-12-07", ["b"]),
  entry("old-a", "2026-12-08", ["a"]),
  entry("nobody", "2026-12-01", []),
  entry("mid-a-b", "2026-12-11", ["a", "b"]),
];

describe("pendingByPolitician", () => {
  it("compte les articles en attente par personne, une fois par article", () => {
    const counts = pendingByPolitician([...QUEUE, entry("twice", "2026-12-02", ["c", "c"])]);
    expect(counts.get("a")).toBe(3);
    expect(counts.get("b")).toBe(2);
    expect(counts.get("c")).toBe(1);
  });
});

describe("orderVerdictQueue", () => {
  it("passe d'abord la personne qui a le plus d'articles en attente, puis le plus ancien", () => {
    expect(orderVerdictQueue(QUEUE).map((e) => e.id)).toEqual([
      "old-a",
      "mid-a-b",
      "recent-a",
      "old-b",
      "nobody",
    ]);
  });

  it("garde les comptes de la file entière quand elle est filtrée sur une personne", () => {
    const counts = pendingByPolitician(QUEUE);
    const onlyB = QUEUE.filter((e) => e.politicianIds.includes("b"));
    expect(orderVerdictQueue(onlyB, counts).map((e) => e.id)).toEqual(["mid-a-b", "old-b"]);
  });

  it("ne modifie pas la liste reçue", () => {
    const before = QUEUE.map((e) => e.id);
    orderVerdictQueue(QUEUE);
    expect(QUEUE.map((e) => e.id)).toEqual(before);
  });

  // The rule holds no name and no party: giving each person's articles to another person, with
  // the same counts, must leave the order of the articles untouched.
  it("applique la même règle à toutes les personnes", () => {
    const swap: Record<string, string> = { a: "c", b: "a" };
    const swapped = QUEUE.map((e) => ({
      ...e,
      politicianIds: e.politicianIds.map((id) => swap[id] ?? id),
    }));
    expect(orderVerdictQueue(swapped).map((e) => e.id)).toEqual(
      orderVerdictQueue(QUEUE).map((e) => e.id)
    );
  });

  it("départage deux personnes au même nombre d'articles par l'ancienneté seule", () => {
    const tie = [
      entry("x-new", "2026-12-10", ["x"]),
      entry("y-old", "2026-12-05", ["y"]),
      entry("x-old", "2026-12-06", ["x"]),
      entry("y-new", "2026-12-09", ["y"]),
    ];
    expect(orderVerdictQueue(tie).map((e) => e.id)).toEqual(["y-old", "x-old", "y-new", "x-new"]);
  });
});
