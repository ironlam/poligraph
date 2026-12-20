import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { BLOCKING_METADATA_UA_MARKER } from "@/lib/cache/cdn-cache-headers";

const call = (url: string, userAgent?: string) =>
  proxy(new NextRequest(url, { headers: userAgent ? { "user-agent": userAgent } : {} }), {
    waitUntil: () => {},
  } as never as Parameters<typeof proxy>[1]);

// NextResponse.next({ request: { headers } }) hands the new request headers to the page through
// x-middleware-request-* headers.
const forwardedUserAgent = (res: Response | undefined) =>
  res?.headers.get("x-middleware-request-user-agent") ?? null;

describe("proxy : pages territoriales en cache CDN", () => {
  it("marque le user agent d'un navigateur", async () => {
    const res = await call("https://poligraph.fr/territoires/communes/brest-29019", "Chrome/131");
    expect(forwardedUserAgent(res)).toBe(`Chrome/131 ${BLOCKING_METADATA_UA_MARKER}`);
  });

  it("marque aussi une requête sans user agent", async () => {
    const res = await call("https://poligraph.fr/territoires/communes/brest-29019");
    expect(forwardedUserAgent(res)).toBe(BLOCKING_METADATA_UA_MARKER);
  });

  it("marque aussi les sous-pages de la commune", async () => {
    const res = await call(
      "https://poligraph.fr/territoires/communes/brest-29019/elections",
      "Chrome/131"
    );
    expect(forwardedUserAgent(res)).toBe(`Chrome/131 ${BLOCKING_METADATA_UA_MARKER}`);
  });

  it("ne touche pas les pages restées en ISR", async () => {
    const res = await call("https://poligraph.fr/politiques/emmanuel-macron", "Chrome/131");
    expect(forwardedUserAgent(res)).toBeNull();
  });
});
