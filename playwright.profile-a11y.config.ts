import { defineConfig } from "@playwright/test";

// Real components and CSS, without a database or public judicial fixtures.
export default defineConfig({
  testDir: "./tests/visual",
  testMatch: "profile-accessibility.spec.ts",
  use: {
    baseURL: "http://127.0.0.1:6006",
    browserName: "chromium",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  workers: 1,
  outputDir: "./tests/visual/test-results",
  reporter: "list",
  webServer: {
    command: "npm run storybook -- --host 127.0.0.1 --ci --no-open",
    url: "http://127.0.0.1:6006/iframe.html",
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
  },
});
