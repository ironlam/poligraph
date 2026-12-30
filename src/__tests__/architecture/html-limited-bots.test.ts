import { describe, expect, it } from "vitest";
import { HTML_LIMITED_BOTS } from "../../../next.config";

// Metadata in <head> for every user agent: crawlers read the canonical there, and a page kept in
// the CDN cache serves one copy to everyone (see next.config.ts).
describe("htmlLimitedBots", () => {
  it.each([
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)",
    "Mozilla/5.0 (compatible; bingbot/2.0)",
    "facebookexternalhit/1.1",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
    "",
  ])("serves blocking metadata to %s", (userAgent) => {
    expect(HTML_LIMITED_BOTS.test(userAgent)).toBe(true);
  });
});
