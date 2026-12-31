import { describe, it, expect } from "vitest";
import { readBoundedText } from "@/lib/api/read-bounded";

function streamed(parts: string[]): { response: Response; pulled: () => number } {
  let pulled = 0;
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (pulled >= parts.length) return controller.close();
      controller.enqueue(encoder.encode(parts[pulled++]));
    },
  });
  return { response: new Response(body), pulled: () => pulled };
}

describe("readBoundedText", () => {
  it("rend le texte UTF-8 d'une réponse sous la limite", async () => {
    const { response } = streamed(["Dé", "cision"]);
    expect(await readBoundedText(response, 100, () => new Error("trop"))).toBe("Décision");
  });

  it("compte des octets, pas des caractères, et coupe la lecture dès la limite dépassée", async () => {
    const { response, pulled } = streamed(["éééé", "éééé", "suite jamais lue", "x"]);
    await expect(readBoundedText(response, 12, () => new Error("trop"))).rejects.toThrow("trop");
    expect(pulled()).toBeLessThan(4);
  });
});
