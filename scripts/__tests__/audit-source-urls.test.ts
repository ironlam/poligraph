import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isFailure,
  isFollowedRedirect,
  isMaintenancePage,
  probeSource,
  type ProbeResult,
} from "../audit-source-urls";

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
    contentType: "text/csv",
    maintenance: false,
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

  it("fails a file served as an HTML page, even above the size floor", () => {
    expect(isFailure(result({ kind: "zip", contentType: "text/html", bytes: 562 }))).toBe(true);
  });

  it("accepts a feed sent with a loose HTML media type", () => {
    expect(isFailure(result({ kind: "rss", contentType: "text/html", bytes: 4096 }))).toBe(false);
  });

  it("still fails a feed that answers with a maintenance page", () => {
    expect(
      isFailure(result({ kind: "rss", contentType: "text/html", bytes: 4096, maintenance: true }))
    ).toBe(true);
  });

  it("accepts an HTML answer from a source whose normal answer is a page", () => {
    expect(isFailure(result({ kind: "html", contentType: "text/html", bytes: 4096 }))).toBe(false);
  });

  it("fails a page that carries the words of a maintenance page", () => {
    expect(
      isFailure(result({ kind: "html", contentType: "text/html", bytes: 4096, maintenance: true }))
    ).toBe(true);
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

  const maintenancePage =
    "<!DOCTYPE html><html><head><title>Site en cours de maintenance</title></head>" +
    "<body><p>Le site est actuellement en maintenance.</p>" +
    " ".repeat(400) +
    "</body></html>";

  it("reads the body of a file announced as HTML and reports the maintenance page", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(respond(200, { "content-type": "text/html", "content-length": "562" }))
      .mockResolvedValueOnce(
        respond(206, { "content-type": "text/html; charset=UTF-8" }, maintenancePage)
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await probeSource(
      { url: "https://data.example/Scrutins.json.zip", service: "sync:scrutins-an", kind: "zip" },
      0
    );

    expect(fetchMock.mock.calls[1]![1].method).toBe("GET");
    expect(result.maintenance).toBe(true);
    expect(isFailure(result)).toBe(true);
  });

  it("keeps a healthy zip on a single HEAD request", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        respond(200, { "content-type": "application/zip", "content-length": "90000000" })
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await probeSource(
      { url: "https://data.example/Scrutins.json.zip", service: "sync:scrutins-an", kind: "zip" },
      0
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(isFailure(result)).toBe(false);
  });

  it("accepts an ordinary page whose normal answer is HTML", async () => {
    const page = "<html><body>" + "<p>Scrutin public</p>".repeat(100) + "</body></html>";
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(respond(200, { "content-type": "text/html; charset=utf-8" }))
        .mockResolvedValueOnce(respond(200, { "content-type": "text/html; charset=utf-8" }, page))
    );

    const result = await probeSource(
      { url: "https://senat.example/scr2024.html", service: "sync:scrutins-senat", kind: "html" },
      0
    );

    expect(result.contentType).toBe("text/html");
    expect(isFailure(result)).toBe(false);
  });

  it("ignores maintenance words beyond the probed bytes when the host ignores Range", async () => {
    const page = "<html><body>" + "x".repeat(5000) + "Le site est en maintenance</body></html>";
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(respond(200, { "content-type": "text/html" }))
        .mockResolvedValueOnce(respond(200, { "content-type": "text/html" }, page))
    );

    const result = await probeSource(
      { url: "https://senat.example/scr2024.html", service: "sync:scrutins-senat", kind: "html" },
      0
    );

    expect(result.bytes).toBe(4096);
    expect(result.maintenance).toBe(false);
  });
});

describe("isMaintenancePage", () => {
  const feed = { url: "https://news.example/rss", service: "sync:press", kind: "rss" as const };
  const page = { url: "https://site.example/", service: "sync:x", kind: "html" as const };

  it("does not take a mislabelled feed with a maintenance headline for a maintenance page", () => {
    const xml =
      '\uFEFF<?xml version="1.0"?>\n<!-- flux --><rss><channel><item><title>Réseau en maintenance</title></item></channel></rss>';
    expect(isMaintenancePage(feed, "text/html", xml)).toBe(false);
  });

  it("still reports a maintenance page served in place of a feed", () => {
    expect(
      isMaintenancePage(feed, "text/html", "<html><title>Site en maintenance</title></html>")
    ).toBe(true);
  });

  it("scans a long run of comments in linear time", () => {
    const comments = "<!--" + "--><!--".repeat(50_000);
    const started = Date.now();
    expect(isMaintenancePage(feed, "text/html", comments + "en maintenance")).toBe(true);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("ignores a response that is not announced as HTML", () => {
    expect(isMaintenancePage(page, "application/xml", "en maintenance")).toBe(false);
  });
});
