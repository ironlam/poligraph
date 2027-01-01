/**
 * Yields, one at a time, the JSON text of each object in the array of a top-level key, without
 * holding the whole document: `{"publications": [ {...}, {...} ]}` gives each `{...}` as a string.
 *
 * Built for the HATVP directory (between 80 and 140 MB depending on the day, no fixed ceiling):
 * parsing it whole costs about a gigabyte of memory. Fed chunk by chunk, this scanner keeps only
 * the object being read. It tracks strings and escapes, so a brace inside a text never counts.
 */
export class JsonArrayObjectSplitter {
  private readonly key: string;
  private state: "seek-key" | "seek-array" | "in-array" | "done" = "seek-key";
  private keyBuffer = "";
  private depth = 0;
  private inString = false;
  private escaped = false;
  private current: string[] = [];
  private currentStart = -1;

  constructor(key: string) {
    this.key = `"${key}"`;
  }

  /** Whether the closing bracket of the array was reached. */
  get finished(): boolean {
    return this.state === "done";
  }

  push(chunk: string): string[] {
    const out: string[] = [];
    let i = 0;
    while (i < chunk.length && this.state !== "done") {
      if (this.state === "seek-key") {
        // The key is matched on a sliding window, so it may span two chunks.
        this.keyBuffer = (this.keyBuffer + chunk[i]).slice(-this.key.length);
        if (this.keyBuffer === this.key) this.state = "seek-array";
        i++;
        continue;
      }
      if (this.state === "seek-array") {
        if (chunk[i] === "[") this.state = "in-array";
        i++;
        continue;
      }
      // in-array
      const ch = chunk[i]!;
      if (this.depth === 0) {
        if (ch === "{") {
          this.depth = 1;
          this.currentStart = i;
        } else if (ch === "]") {
          this.state = "done";
        }
        i++;
        continue;
      }
      if (this.inString) {
        if (this.escaped) this.escaped = false;
        else if (ch === "\\") this.escaped = true;
        else if (ch === '"') this.inString = false;
      } else if (ch === '"') {
        this.inString = true;
      } else if (ch === "{" || ch === "[") {
        this.depth++;
      } else if (ch === "}" || ch === "]") {
        this.depth--;
        if (this.depth === 0) {
          this.current.push(chunk.slice(this.currentStart, i + 1));
          out.push(this.current.join(""));
          this.current = [];
          this.currentStart = -1;
        }
      }
      i++;
    }
    if (this.depth > 0 && this.currentStart >= 0) {
      this.current.push(chunk.slice(this.currentStart));
      this.currentStart = 0;
    }
    return out;
  }
}
