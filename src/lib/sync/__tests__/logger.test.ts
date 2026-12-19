import { afterEach, describe, expect, it, vi } from "vitest";
import { createSyncLogger } from "../logger";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("createSyncLogger", () => {
  it("prints the line as written in a terminal", () => {
    vi.stubEnv("VERCEL", "");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});

    createSyncLogger("rne").info("\n  Parsed 12 maire records");

    expect(log).toHaveBeenCalledWith("\n  Parsed 12 maire records");
  });

  it("appends the fields to the line in a terminal", () => {
    vi.stubEnv("VERCEL", "");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    createSyncLogger("checkpoint").error("Failed to save checkpoint", {
      error: new Error("disk full"),
      attempt: 2,
    });

    expect(error).toHaveBeenCalledWith("Failed to save checkpoint error=disk full attempt=2");
  });

  it("emits one JSON line per call on Vercel, with level, scope and fields", () => {
    vi.stubEnv("VERCEL", "1");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    createSyncLogger("partis").warn("\n  Not found: A, B", { count: 2 });

    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.parse(warn.mock.calls[0]![0] as string)).toEqual({
      level: "warn",
      scope: "partis",
      msg: "Not found: A, B",
      count: 2,
    });
  });

  it("keeps the name and message of an error on Vercel", () => {
    vi.stubEnv("VERCEL", "1");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    createSyncLogger("checkpoint").error("Failed to save checkpoint", {
      error: new TypeError("disk full"),
    });

    expect(JSON.parse(error.mock.calls[0]![0] as string)).toEqual({
      level: "error",
      scope: "checkpoint",
      msg: "Failed to save checkpoint",
      error: { name: "TypeError", message: "disk full" },
    });
  });

  it("routes each level to its console method", () => {
    vi.stubEnv("VERCEL", "");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const logger = createSyncLogger("x");

    logger.info("a");
    logger.warn("b");
    logger.error("c");

    expect(log.mock.calls).toEqual([["a"]]);
    expect(warn.mock.calls).toEqual([["b"]]);
    expect(error.mock.calls).toEqual([["c"]]);
  });
});
