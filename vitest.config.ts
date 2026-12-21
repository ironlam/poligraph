import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      exclude: ["node_modules/", "src/test/", "src/generated/", "**/*.d.ts"],
    },
    // Two projects, so that only the tests that render get a DOM. Building jsdom for every file
    // cost more than the tests themselves. A `.test.ts` that needs one says so on its first line:
    // `// @vitest-environment jsdom`.
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          setupFiles: ["./src/test/setup-node.ts"],
          include: ["src/**/*.{test,spec}.{js,ts}", "scripts/**/*.{test,spec}.{js,ts}"],
          exclude: ["**/*.e2e.test.ts", "node_modules/", "dist/", "public/**"],
        },
      },
      {
        extends: true,
        test: {
          name: "dom",
          environment: "jsdom",
          setupFiles: ["./src/test/setup.tsx"],
          include: ["src/**/*.{test,spec}.{jsx,tsx}", "scripts/**/*.{test,spec}.{jsx,tsx}"],
          exclude: ["node_modules/", "dist/", "public/**"],
        },
      },
    ],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "server-only": path.resolve(__dirname, "./src/test/server-only-stub.ts"),
    },
  },
});
