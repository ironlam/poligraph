import { afterEach, describe, expect, it, vi } from "vitest";
import { isFailure, isFollowedRedirect, probeSource, type ProbeResult } from "../audit-source-urls";

const source = {
  url: "https://example.com/source.csv",
  service: "sync:example",
  kind: "csv" as const,
};

function result(overrides: Partial<ProbeResult>): ProbeResult {
  return {
    ...source,
    status: 200,
    method: "HEAD",
    bytes: 1024,
    redirected: false,
    location: null,
    followedTo: null,
    error: null,
    skipped: false,
    ...overrides,
  };
}

describe("isFailure", () => {
  it("detects a dead 404 response with a tiny body", () => {
    expect(isFailure(result({ status: 404, bytes: 146 }))).toBe(true);
  });

  it("detects redirects even when the provider answers with a 3xx", () => {
    expect(isFailure(result({ status: 302, redirected: true }))).toBe(true);
  });

  it("does not fail a skipped secret-backed API locally", () => {
    expect(isFailure(result({ status: null, skipped: true, method: "SKIP" }))).toBe(false);
  });
});

describe("isFollowedRedirect", () => {
  const from = "https://www.data.gouv.fr/api/1/datasets/r/abc";

  it("follows data.gouv.fr resource links to their dated file", () => {
    expect(
      isFollowedRedirect(302, "https://static.data.gouv.fr/resources/x/20261201/file.csv", from)
    ).toBe(true);
    expect(isFollowedRedirect(301, "/api/1/datasets/r/abc", from)).toBe(true);
  });

  it("still reports a redirect that leaves data.gouv.fr", () => {
    expect(isFollowedRedirect(301, "https://www.franceinfo.fr/politique.rss", from)).toBe(false);
    expect(isFollowedRedirect(302, "https://static.data.gouv.fr.evil.test/x", from)).toBe(false);
    expect(isFollowedRedirect(302, "http://static.data.gouv.fr/x", from)).toBe(false);
  });

  it("ignores a non-redirect status", () => {
    expect(isFollowedRedirect(200, "https://static.data.gouv.fr/x", from)).toBe(false);
  });
});

describe("probeSource", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function respond(status: number, headers: Record<string, string> = {}, body = "") {
    return new Response(status === 204 || status === 304 ? null : body, { status, headers });
  }

  it("reports a data.gouv.fr resource link as healthy once its redirect lands on a file", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        respond(301, { location: "https://www.data.gouv.fr/api/1/datasets/r/abc" })
      )
      .mockResolvedValueOnce(
        respond(302, { location: "https://static.data.gouv.fr/resources/x/file.csv" })
      )
      .mockResolvedValueOnce(respond(200, { "content-length": "900000" }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await probeSource(
      { url: "https://www.data.gouv.fr/fr/datasets/r/abc", service: "sync:x", kind: "csv" },
      0
    );

    expect(isFailure(result)).toBe(false);
    expect(result.followedTo).toBe("https://static.data.gouv.fr/resources/x/file.csv");
  });

  it("reads the body when HEAD announces an empty feed", async () => {
    const feed = "<rss>" + "x".repeat(2000) + "</rss>";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(respond(200, { "content-length": "0" }))
      .mockResolvedValueOnce(respond(200, {}, feed));
    vi.stubGlobal("fetch", fetchMock);

    const result = await probeSource(
      { url: "https://news.example/rss", service: "sync:press", kind: "rss" },
      0
    );

    expect(fetchMock.mock.calls[1]![1].method).toBe("GET");
    expect(isFailure(result)).toBe(false);
  });

  it("tries once more after a 503 before reporting it", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(respond(503))
      .mockResolvedValueOnce(respond(200, { "content-length": "5000" }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await probeSource(
      { url: "https://site.example/feed", service: "sync:press", kind: "rss" },
      0
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(isFailure(result)).toBe(false);
  });

  it("still fails a dead file after the retry", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond(404, { "content-length": "146" })));

    const result = await probeSource(source, 0);

    expect(isFailure(result)).toBe(true);
  });
});
