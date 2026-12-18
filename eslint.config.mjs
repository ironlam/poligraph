import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import eslintConfigPrettier from "eslint-config-prettier";

// Shared by two blocks below: ESLint replaces a rule's options from one block to the next, it does
// not merge them.
const ENV_RESTRICTIONS = [
  {
    selector:
      "MemberExpression[object.type='MemberExpression'][object.object.name='process'][object.property.name='env']:not([computed=false][property.name=/^(NODE_ENV|NEXT_RUNTIME|NEXT_PHASE|VERCEL|VERCEL_[A-Z_]+|NEXT_PUBLIC_VERCEL_[A-Z_]+|GITHUB_SHA|GITHUB_EVENT_NAME)$/])",
    message:
      "Lire cette variable via `env` (@/config/env/server) ou `clientEnv` (@/config/env/client), après l'avoir déclarée dans src/config/env/schema.ts.",
  },
  {
    selector:
      "Program:has(> ExpressionStatement[directive='use client']) ImportDeclaration[source.value=/config\\/env\\/server$/]",
    message:
      "Un composant client ne lit pas l'environnement serveur. Utiliser `clientEnv` (@/config/env/client), ou passer la valeur en prop depuis le serveur.",
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  eslintConfigPrettier,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated files:
    "src/generated/**",
    // Local one-off scripts, gitignored:
    "scripts/.local/**",
    // Git worktrees (contain their own .next/build artifacts):
    ".worktrees/**",
    ".claude/worktrees/**",
    // Local Storybook output:
    "storybook-static/**",
  ]),
  {
    rules: {
      "no-console": "warn",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
    },
  },
  // React Hooks is provided by eslint-config-next only for application files.
  // Keep its rule in that same perimeter so root tooling files remain lintable.
  {
    files: ["src/**/*.{js,jsx,ts,tsx}"],
    rules: {
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  // Environment variables go through src/config/env, which types them and documents them once.
  // The names left out are injected by the platform, and Next replaces some of them at build time.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      "src/config/env/**",
      "src/test/**",
      "src/**/__tests__/**",
      "src/**/__e2e__/**",
      "src/**/*.{test,spec,stories}.{ts,tsx}",
    ],
    rules: {
      "no-restricted-syntax": ["error", ...ENV_RESTRICTIONS],
    },
  },
  // An admin server action is a network endpoint. Every export of a "use server" file under
  // src/app/admin goes through adminAction or adminActionArgs (src/lib/admin/action.ts), which
  // check the session and validate the arguments before the handler runs.
  {
    files: ["src/app/admin/**/*.{ts,tsx}"],
    ignores: ["src/**/__tests__/**", "src/**/*.{test,spec,stories}.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...ENV_RESTRICTIONS,
        {
          selector:
            "Program:has(> ExpressionStatement[directive='use server']) > ExportNamedDeclaration > FunctionDeclaration, Program:has(> ExpressionStatement[directive='use server']) > ExportDefaultDeclaration, Program:has(> ExpressionStatement[directive='use server']) > ExportAllDeclaration, Program:has(> ExpressionStatement[directive='use server']) > ExportNamedDeclaration[exportKind!='type'] > ExportSpecifier[exportKind!='type']",
          message:
            "Une server action admin s'écrit `export const nom = adminAction(schema, handler)` (@/lib/admin/action).",
        },
        {
          selector:
            "Program:has(> ExpressionStatement[directive='use server']) > ExportNamedDeclaration > VariableDeclaration > VariableDeclarator:not([init.type='CallExpression'][init.callee.name=/^adminAction(Args)?$/])",
          message:
            "Une server action admin s'écrit `export const nom = adminAction(schema, handler)` (@/lib/admin/action).",
        },
      ],
    },
  },
  // Layers. src/config and src/types are leaves: a label or a constant that imports a lib module
  // is how the import cycles formed. @/lib/utils stays allowed in config, it imports no project file.
  {
    files: ["src/config/**/*.{ts,tsx}"],
    ignores: ["src/**/__tests__/**", "src/**/*.{test,spec}.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^@/(?!config/|types(/|$)|generated/prisma|lib/utils$)",
              message:
                "src/config n'importe que src/config, src/types et @/generated/prisma. Un type partagé va dans src/types.",
            },
          ],
        },
      ],
    },
  },
  // A component types its props from src/types: importing a service pulls the database client
  // into the graph of a file that may ship to the browser.
  {
    files: ["src/components/**/*.{ts,tsx}"],
    ignores: ["src/**/__tests__/**", "src/**/*.{test,spec,stories}.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^@/services(/|$)",
              message:
                "Un composant n'importe pas src/services. Les types de retour d'un service vivent dans src/types.",
            },
          ],
        },
      ],
    },
  },
  // Scripts are command-line tools: they print. Everything else of the base config applies.
  {
    files: ["scripts/**/*.{js,mjs,cjs,ts,mts,tsx}"],
    rules: {
      "no-console": "off",
    },
  },
  {
    files: ["scripts/**/*.cjs"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  // Allow console in server-side code (API routes, sync services, CLI utilities)
  {
    files: [
      "src/app/api/**/*.ts",
      "src/services/**/*.ts",
      "src/lib/sync/**/*.ts",
      "src/lib/api/**/*.ts",
      "src/lib/auth.ts",
    ],
    rules: {
      "no-console": "off",
    },
  },
]);

export default eslintConfig;
