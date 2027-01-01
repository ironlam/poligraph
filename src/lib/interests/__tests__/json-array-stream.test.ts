import { describe, expect, it } from "vitest";
import { JsonArrayObjectSplitter } from "@/lib/interests/json-array-stream";

const doc = JSON.stringify({
  meta: { publications: "not the array" },
  publications: [{ a: 1, t: 'brace } and " quote {' }, { b: { c: [1, 2] } }],
});

function split(chunkSize: number) {
  const s = new JsonArrayObjectSplitter("publications");
  const out: string[] = [];
  for (let i = 0; i < doc.length; i += chunkSize) out.push(...s.push(doc.slice(i, i + chunkSize)));
  return { out, finished: s.finished };
}

describe("JsonArrayObjectSplitter", () => {
  it.each([1, 3, 7, 1000])("yields each object whole with chunks of %i characters", (size) => {
    const { out, finished } = split(size);
    expect(out.map((o) => JSON.parse(o))).toEqual([
      { a: 1, t: 'brace } and " quote {' },
      { b: { c: [1, 2] } },
    ]);
    expect(finished).toBe(true);
  });

  it("reports an unfinished array on a truncated file", () => {
    const s = new JsonArrayObjectSplitter("publications");
    s.push(doc.slice(0, doc.length - 5));
    expect(s.finished).toBe(false);
  });
});
