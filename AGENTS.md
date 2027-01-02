# AGENTS.md

Guidelines for AI coding assistants (Claude Code, Cursor, Codex, Aider, and any future agent) contributing to Poligraph.

This file follows the [agents.md](https://agents.md) convention. Human contributors should read it too; it captures what a new engineer needs to be productive without breaking the editorial mission.

---

## 1. What is Poligraph

Poligraph is a civic observatory of French political life. It aggregates public data about politicians, their mandates, their parliamentary votes, the judicial affairs they are involved in, the fact-checks made on their statements, and the press coverage they receive. The goal is to let any citizen verify, in one place, what their elected representatives do and say.

**Mission**: inform citizens with rigor, in a non-partisan way, using verifiable sources only.

**Stack**: Next.js 16 (App Router), React 19, Prisma 7, PostgreSQL (Supabase), TypeScript, Tailwind CSS 4, Inngest for async jobs, hosted on Vercel.

**Public site**: [poligraph.fr](https://poligraph.fr). **Source**: [github.com/ironlam/poligraph](https://github.com/ironlam/poligraph).

---

## 2. Editorial principles (non-negotiable)

These principles are constraints on every line of code, every generated string, every database write. They override convenience, performance, and cleverness. If a task conflicts with one of them, stop and flag the conflict.

1. **Civic mission over product metrics.** Every feature must serve citizen information. Engagement, virality, and retention are secondary.

2. **Strict non-partisanship.** Apply identical criteria to all politicians regardless of party. Never add party-specific heuristics, exceptions, or weights. If you catch yourself writing `if (party === "X")`, stop.

3. **Presumption of innocence (article 9-1 du Code civil).** Profiles with an ongoing judicial case must display the presumption-of-innocence mention. The default involvement level for a mentioned person is `MENTIONED_ONLY`. Never escalate involvement without explicit editorial validation and a verified source.

4. **Verified sources only.** Every judicial affair requires at least one verifiable journalistic source. The admitted editorial hosts are recorded centrally in `src/config/affair-sources.ts`: national, regional and local newsrooms explicitly verified before admission. An admitted publisher does not establish a claim: read the article and verify its content, date and attribution. Do not extend admission to other domains or subdomains by analogy. Never import from blogs, forums, social media, or unverified aggregators. Official data (Assemblée Nationale, Sénat, Gouvernement, HATVP) prevails over third-party interpretation.

   **One bounded exception: a candidate's own posts.** The fiche of a presidential candidate may show that candidate's latest public Bluesky posts, as the candidate's own words and never as a source. The rules are closed:
   - **Closed registry.** Only an account recorded in `src/config/candidats-bluesky.ts` is read, admitted by a human after checking that it belongs to the candidate (linked from the official campaign site). No account is admitted by analogy or by search.
   - **One place, one label.** The posts appear only on the candidate's fiche, in a separate block titled « Publications du candidat, non vérifiées par Poligraph ». Each post shows its date and links to the original.
   - **Never a fact.** A post is never stored, and never feeds the fil of a territory, a counter, search, the API, an RSS feed, the sitemap, structured data or an AI prompt. It is never the source of an affair, a measure, a meeting or any claim Poligraph makes.
   - **No editorial hand.** The same number of latest original posts for every candidate, in the order of the network, text only. No selection, ranking, summary or highlight. Reposts and replies are left out.
   - **No stated absence.** A candidate without a registered account gets no block and no mention.
   - **X.** A link to the account at most, never its content.

   Everything else in this principle stands: nothing is imported from social media.

5. **Transparency end-to-end.** Code is open. Methodology is documented. Every displayed claim must be traceable back to its source. If you add a data field, add a way for users to see where it came from.

6. **AI usage is narrow and declared.** AI is authorized for: classification, entity resolution, mention detection, moderation assistance, summarization of public documents from verified sources. AI is NOT authorized for: generating editorial content about people, writing biographies freehand, inferring motives, speculating on affairs, or producing any user-facing text that claims a fact not present in the source data. Biographies come from structured Wikidata, then human review.

7. **Gravity classification follows Sapin II logic.** Mandate-tied offenses rank highest: probity offenses in the strict AFA sense (corruption, influence peddling, illegal taking of interest, favoritism, embezzlement of public funds) and illegal political financing (campaign or party). They rank above serious infractions (fraud, harassment, abuse), which rank above other infractions. Illegal political financing is NOT a probity offense: it has its own badge and never feeds the probity badge, filter or counters. This reflects mandate-specific gravity, not personal moral judgment.

8. **Inclusion scope.** French politicians only, living or deceased less than ten years ago, who held a mandate or are involved in a political judicial affair. No foreign leaders, no pre-1958 figures, no private citizens.

9. **Right of reply and GDPR.** Any cited person can request correction or removal. Only public data. When in doubt, err on the side of the person cited.

---

## 3. Repository layout

```
src/
  app/              Next.js App Router: pages and API routes
  components/       React components (46 domain directories, 2027-01-02)
  config/           Constants, labels, enums, navigation
  services/         Business logic (sync services, affairs logic)
  lib/              Utilities
    db.ts             Prisma singleton (extended client, pg pool, serverless-tuned)
    auth.ts           Admin HMAC auth
    api/              API wrappers and external clients
    data/             Data-access functions (imported by pages)
    cache.ts          Caching helpers + tag invalidation
    affair-matching/  Affair <-> Politician resolver (signals + combiner)
    identity/         Identity resolution v2 (signal pipeline)
  inngest/          Async job orchestration
  types/            Domain interfaces
  hooks/            React hooks
  generated/prisma/ Auto-generated Prisma client (never edit)
prisma/             Schema and manual migrations
scripts/            Ops scripts (sync, backfill, fix, audit)
```

**Path alias**: `@/*` maps to `./src/*`.

**Prisma client**: import from `@/generated/prisma`, not `@prisma/client`. Prisma types: `import { Prisma } from "@/generated/prisma"`.

---

## 4. Commands

### Quick start

```bash
node -v                # Must be 24.x (package.json engines)
npm install
# Set up .env with DATABASE_URL, ADMIN_PASSWORD, ANTHROPIC_API_KEY
npm run db:generate    # Generate Prisma client
npm run dev            # Dev server on localhost:3000
```

### Daily development

```bash
npm run dev            # Next.js dev server
npm run build          # prisma generate + next build
npm run typecheck      # TypeScript strict, no emit
npm run lint           # ESLint + prettier
npm run format         # Prettier fix
npm run test           # Vitest watch
npm run test:run       # Vitest single run (CI)
npm run test:coverage  # Vitest with coverage
npm run test:changed   # Only the tests reached by files changed since origin/main
npm run test:related -- src/lib/foo.ts  # Only the tests that import these files
```

Locally, run `test:changed` (or `test:related` on the files you touched), never the full suite: CI runs it in three shards on every PR. Tests run in two Vitest projects: `node` for `*.test.ts`, `dom` (jsdom) for `*.test.tsx`. A `.test.ts` that needs a DOM starts with `// @vitest-environment jsdom`.

### Database

```bash
npm run db:generate    # Regenerate Prisma client
npm run db:push        # Push schema to the configured DATABASE_URL
npm run db:studio      # Prisma Studio
```

`db:push` is for a local or disposable database. Production migrations are applied by hand, never by the build: read `docs/RUNBOOK.md` §1.5 « Migrations en production », and state in every PR that adds a migration whether it must be applied before the merge (additions read at build time) or after the deployment (removals).

### Production enum changes: expand, deploy, move data

An old generated Prisma client cannot read a row containing a new enum value.
Use separate PRs, not just separate SQL files:

1. Add enum values and code capable of reading them. Do not write the new values yet.
2. Apply the additive migration and deploy. Verify production is READY and smoke-test the affected pages.
3. Only then merge and apply the data migration in a later PR. Keep old enum values until all readers and rows have moved.

Never move data after a failed deployment. `Enum rollout safety` checks all changed
migrations together and rejects UPDATE/INSERT/MERGE statements referencing a value
added in the same PR. This guard catches literal writes, not dynamic SQL, scripts or
manual database operations; those must follow the same deployment sequence.

### Diagnostics

```bash
npm run perf:check [slug]                               # Vote index scans, EXPLAIN ANALYZE
npx tsx scripts/rescan-affair-politicians.ts --verbose  # Retrofit affair-politician resolver
npm run audit:affairs                                   # Judicial affair quality audit
npm run wikidata:lookup -- "nom"                        # Local Wikidata Q-ID lookup
```

### Sync pipelines

Full list in `package.json` under `scripts`. Most have a `:stats` dry-run variant. Grouped by domain:

- **Politicians**: `sync:assemblee`, `sync:senat`, `sync:gouvernement`, `sync:president`, `sync:europarl`
- **Enrichment**: `sync:hatvp`, `sync:photos`, `sync:deceased`, `sync:birthdates`, `sync:careers`, `sync:partis`
- **Votes**: `sync:scrutins-an`, `sync:scrutins-senat`
- **Legislation**: `sync:legislation`, `sync:legislation:content`
- **Content**: `sync:press`, `sync:factchecks`, `sync:moderate`, `sync:enrich`
- **Elections**: `sync:rne:maires`, `sync:elections:municipales`, `sync:resultats-csv`
- **Orchestration**: `sync:daily`, `sync:full`

### Running arbitrary scripts

```bash
npx tsx scripts/my-script.ts
npx tsx --env-file=.env scripts/x.ts   # When env loading is needed. There is no `dotenv` binary
                                       # here: `npx dotenv` fails with "could not determine
                                       # executable to run".
```

### What belongs in `scripts/`

Two kinds of script live here, and only one of them stays.

**Durable**: re-runnable against any database state, assumes no particular
starting point. `sync-*`, read-only `audit-*`, `debug-*`, `seed-*`. Lives in
`scripts/` and gets a `package.json` entry so it is discoverable.

**One-shot**: assumes a specific broken state that stops existing the moment the
script succeeds. `backfill-*`, `migrate-*`, `fix-*`. Either write it in
`scripts/.local/` (gitignored), or land it in `scripts/` and delete it in the PR
that follows its run. A completed backfill has no second use: the state it
repairs is gone.

The distinction is the exit, not the prefix. A backfill kept "just in case" is
dead weight that every contributor has to read past, and any deleted script comes
back with `git log --diff-filter=D --name-only`.

`src/__tests__/consistency.test.ts` enforces the mechanical half of this: every
`package.json` entry and every `sync-full.ts` step must point at a file that
exists. Deleting a wired script without unwiring it fails CI.

---

## 5. Architecture essentials

### Data layer pattern

Pages import and render. Data modules query and cache. Business logic sits in services.

- **Data functions** live in `src/lib/data/`, one file per domain (politicians, affairs, parties, elections, scrutins, etc.).
- Convention: `queryX()` private uncached, `getXFiltered()` cached with bounded params, `searchX()` uncached for free-text, `getX()` router choosing between them.
- **Free-text search** goes through the shared engine in `src/lib/search/engine.ts`: a field from `SEARCH_FIELDS` (its expression must match its trigram index exactly), and for a listing a scope in `src/lib/search/scopes/<domain>.ts`. Never `unaccent(col) ILIKE`, a Prisma `contains` on a raw column, or a page-specific engine. See `docs/engineering/search.md`.
- **Prisma Decimal fields** (e.g. `Affair.fineAmount`) cannot cross the RSC/Client boundary. Convert with `Number()` in the data function, not in the component.

### Where does my code go?

The sentence above leaves one box unnamed, and the codebase filled it in three different ways. Four homes, one question each.

| Ask                                   | Home                       | Rule                                                              |
| ------------------------------------- | -------------------------- | ----------------------------------------------------------------- |
| Reading for a page or a screen?       | `src/lib/data/<domain>.ts` | Queries and caches. **Never writes.**                             |
| A rule of the domain?                 | `src/lib/<domain>/`        | Pure: values in, values out. **No database, no network.**         |
| Talking to something outside?         | `src/lib/api/`             | The only outbound network clients under `src/lib/`.               |
| A write, a pipeline, a sync, a guard? | `src/services/<domain>/`   | Writes and orchestrates. Transactions and external I/O live here. |

Read it as a decision, not a taxonomy: `sentence-split.ts` turns a sentence into its parts and touches nothing, so it is `src/lib/affairs/`. `getCondamnations()` renders a page, so it is `src/lib/data/`. `discover-affairs.ts` calls the press, resolves, and writes in bulk, so it is `src/services/sync/`. A rule that must read the database to decide, such as the publication guard, is a service: it takes its transaction and calls the pure checks of `src/lib/<domain>/`.

**The rule for `src/lib/<domain>/` changed on 2026-12-19.** It used to allow database reads and writes, and 67 modules still do (2026-12-30), through the alias or a relative path such as `../db`. The affairs domain migrated first, and dependency-cruiser now keeps `src/lib/affairs/` free of `@/lib/db` (`affairs-domain-is-pure` in `.dependency-cruiser.cjs`). The others are listed in `src/__tests__/architecture/lib-db-debt.json`, a ratchet: `layering-guards.test.ts` fails on a module of `src/lib/<domain>/` that imports `@/lib/db` without being listed, and on an entry that no longer does. Remove the entry in the PR that moves the module; never add one: on a pull request, `scripts/check-debt-ratchet.mjs` (Code Quality Guards, Architecture) refuses any entry of `lib-db-debt.json` or `page-db-debt.json` that the target branch does not have, even when another one leaves. The others move when someone works on them, one domain per pull request, never as a side effect.

Enforced by ESLint (`guards/read-layer-writes`, `guards/lib-network` in `eslint.config.mjs`) and by dependency-cruiser (`public-page-not-to-db`, `affairs-domain-is-pure`).

Two more ratchets carry debt that predates the rules, both frozen: four `src/lib/` modules that fetch, each under an `eslint-disable-next-line guards/lib-network` that states its reason, and `PAGE_DB_DEBT` in `src/__tests__/architecture/page-db-debt.json`, which `layering-guards.test.ts` keeps free of stale entries (seven public pages importing `@/lib/db` instead of reading through `src/lib/data/`). Entries come off the lists as code migrates. Adding one fails review.

### Import direction

No import cycle in `src`, type-only imports included. `npm run check:deps` runs dependency-cruiser with the rules of `.dependency-cruiser.cjs` (CI job `Dependency rules`); run it before pushing when you move a type or add an import across layers.

- A type read by two layers lives in `src/types/`. A file there holds types and imports nothing but `@/generated/prisma` (`moderation-preflight.ts`, with its zod schemas and its import of a service, predates the rule).
- `src/config` imports `src/config`, `src/types`, `@/generated/prisma` and `@/lib/utils`, nothing else. A vocabulary whose type is derived from an array (`(typeof CODES)[number]`) lives in `src/config` with its array; the `src/lib` module that owns the rules re-exports it.
- A component never imports `src/services`: it types its props from `src/types`.

dependency-cruiser enforces all three, and that a public page does not import `@/lib/db`. A ban on who imports whom goes in `.dependency-cruiser.cjs`; a ban on a syntax is an ESLint rule (`guards/*` in `eslint.config.mjs`).

### API route patterns

- **Public routes**: `withPublicRoute()` from `@/lib/api/with-public-route` (try-catch, 500 handler).
- **Admin routes**: `withAdminAuth()` from `@/lib/api/with-admin-auth`. Never write inline `isAuthenticated()`. CI blocks admin routes without it.
- **Admin mutations**: always wrap with `withValidation(schema)` from `@/lib/security/validate` and write to `db.auditLog` on every mutation.
- **Admin server actions**: in a `"use server"` file under `src/app/admin`, every export is `export const name = adminAction(schema, handler)` from `@/lib/admin/action` (`adminActionArgs` for positional arguments). The wrapper checks the session, then validates the arguments with zod: they arrive as `unknown`, whatever the caller's types say. ESLint refuses any other export, and refuses an inline action (a `"use server"` directive inside a function) anywhere under `src/app/admin`: put it in an `actions.ts` or `_actions/` module next to the page. Pass `onInvalid` when the screen expects a returned error rather than a thrown one.
- **Pagination**: `parsePagination()` from `@/lib/api/pagination` — never inline `parseInt(searchParams.get("page"))`.
- **v1 public API**: CORS `*`, tiered `withCache()` (`static` 1h, `daily` 5 min, `stats` 15 min).
- **CSV exports**: `stripMarkdownForCSV()` from `@/lib/csv`, max 50k rows, `poligraphId` is the primary stable join key.
- **Rate limits**: tiers applied in `src/proxy.ts` (Upstash sliding window per IP), with `X-RateLimit-*` and `Retry-After` on 429. Read the tier definitions in the code; do not copy thresholds into docs.

### Admin code: one shape for new screens

The admin grew three ways of doing the same thing: API routes called with `fetch` from client components, server actions, and pages that write on their own. Existing screens stay as they are. A new screen, or a new mutation on an existing one, follows this shape:

1. **Read in the server `page.tsx`.** Admin pages may query `db` directly: nothing is cached there. A read shared by two screens moves to `src/lib/data/`.
2. **Write through a server action** in an `actions.ts` next to the page, built with `adminAction(schema, handler)`. The handler holds no business rule: it calls a function of `src/services/<domain>/`, which does the write, the `auditLog` entry and the cache invalidation.
3. **Client components get their data as props and call the action.** No `fetch("/api/admin/...")` in a new component.
4. **A route under `/api/admin` is for what an action cannot do**: a file download or export, a stream, an upload, or a caller that is not the admin screen. It keeps `withAdminAuth()` and `withValidation()`, and calls the same service function as the action would.

Moving an existing screen to this shape is its own PR, one screen at a time, never a side effect of another change.

### Environment variables

Application code never reads `process.env.NAME` directly. Declare the variable in `src/config/env/schema.ts`, add its line to `.env.example`, then read it through `env` (`@/config/env/server`) or, for a `NEXT_PUBLIC_*` name, through `clientEnv` (`@/config/env/client`). ESLint refuses a direct read, refuses `process.env` handled as a whole (passed to a function, destructured, spread), and refuses the server module in a `"use client"` file.

- Every variable is optional by default: a missing one must not break a build, a test or a script. Handle the absence where the variable is used.
- The few that production cannot run without are in `productionEnvSchema`. `next.config.ts` checks them when the build targets production and stops the build with the names at fault.
- Names injected by the platform stay literal: `NODE_ENV`, `NEXT_RUNTIME`, `NEXT_PHASE`, `VERCEL_*`, `GITHUB_SHA`, `GITHUB_EVENT_NAME`. A function that takes them as an argument gets an object built from those names, not `process.env`.
- The site URL is `SITE_URL` from `@/config/site`, built from `NEXT_PUBLIC_SITE_URL`.
- `scripts/` may still read `process.env` for what only a script needs.

### Key domain models

- **Politician** — core entity. `publicId` (poligraphId) is a stable public identifier of the form `PG000001`. Auto-generated by the Prisma extension in `src/lib/db.ts`.
- **Mandate** — political office. 1:1 associations for specialized data: `MandateLocal` (communeId, functionStart), `MandateGovernment` (governmentName), `MandateParliamentary` (parliamentaryGroupId), `MandateEuropean` (europeanGroupId).
- **Affair** — judicial case. Use `COALESCE(startDate, factsDate, createdAt)` for chronological sort. Display party with `getAffairPartyDisplay()` from `@/lib/affairs/party-display.ts`, never raw `affair.partyAtTime || politician.currentParty`. UI uses 4-level certainty (ETABLI > PRONONCE > EN_COURS > CLOS_FAVORABLE) from `@/config/certainty.ts`, not severity labels.
- **Scrutin** — parliamentary vote. Linked to legislative dossiers via `seanceRef` <-> `reunionRef` (the `dossierLegislatif` JSON field is always null; never rely on it).
- **Party vs ParliamentaryGroup** — never create a Party for a parliamentary group. Groups live in `ParliamentaryGroup`, linked to parties via `defaultPartyId`.
- **PublicationStatus** — controls public visibility: PUBLISHED, DRAFT, ARCHIVED, EXCLUDED, REJECTED.

### Identity resolution

Two distinct resolver systems:

- **Identity v2** (`src/lib/identity/`) — resolves a structured person description to a Politician row. Composable signal evaluators (birthdate, department, first-name, gender, external-id) feed a log-LR combiner. Auto-links only on `SAME` (>=0.95). `UNDECIDED` requires manual review.
- **Affair-to-Politician** (`src/lib/affair-matching/`) — decides which politician a candidate affair mentions. Nine signal evaluators, log-LR combiner, three-tier judgment (SAME / UNDECIDED / NO_MATCH). Every import pipeline (press analysis, discover-affairs, manual admin) calls the resolver. Every decision writes an `AffairPoliticianDecision` audit row. Admin review: `/admin/affair-matching/`.

### Caching strategy

- `"use cache"` directive: only for functions with bounded params, never with free-text search.
- `cacheLife("synced")` everywhere (custom profile in `next.config.ts`, revalidate 24 h). A route's
  effective ISR revalidate is the MIN of its own and of every `"use cache"` boundary it reads, so a
  single short profile re-blocks the whole route: that is what produced 8.7M ISR writes in July 2026.
  Freshness comes from `revalidateTag`, not from the timer. Two documented exceptions carry a shorter
  profile, both read by the admin only: the pipeline dashboard and the duplicate count. A public
  answer that flips on the clock (is this ballot over?) caches its rows under `synced` and reads
  the clock outside the cached function, as `getPastElectionSlugs` does: the header reads it on
  every page, and under `hours` every route was revalidated each hour and expired after a day.
  Enforced by `src/__tests__/architecture/cachelife-profiles.test.ts`, which also checks that
  each exemption still matches reality.
- `cacheTag()` uses entity-based tags (`politicians`, `affairs`, `parties`, `elections`) for targeted invalidation.
- `export const revalidate = N` (ISR) for listing pages with search.
- `React.cache()` to deduplicate between `generateMetadata()` and `page()`.
- **`/politiques/[slug]` reads a precomputed document** (`PoliticianProfileSnapshot`, tag `politician:<slug>` only). A write that changes data shown on the profile must call `requestProfileRefresh` (async, Inngest) or `refreshProfilesForModeration` (publication changes, synchronous); enforced by `src/__tests__/architecture/profile-refresh-write-points.test.ts`.
- **Never combine `generateStaticParams` with `searchParams`** on a page with `useCache: true` — it crashes with `DYNAMIC_SERVER_USAGE`. Use `revalidate = N` alone.

### Downstream work follows real changes

A sync, an import, a cron or an admin action triggers downstream work (Inngest events, profile recomputes, `revalidateTag` / `revalidatePath`, CDN purges, Blob uploads, emails) only for what it actually changed. Each of these is billed or rewrites cached pages, and a job that fans out on everything it _read_ multiplies the cost by the size of the dataset on every run.

- **Compare before writing.** Read the stored row, skip the write when nothing differs, and have the writer return whether it changed something (`"created" | "updated" | "unchanged"`, or a boolean). An unconditional `update` or `upsert` also moves `updatedAt`, which other gates read as a change.
- **Collect the changed ids, not the matched ids.** The list passed to `requestProfileRefresh`, to a purge or to `inngest.send` is built from writes that reported a change.
- **Rerunning a job on identical input is a no-op downstream**: no event, no recompute, no purge. Retries and manual reruns rely on it.
- **Fan-out has a bound.** Past a threshold, one batched job replaces one event per row (see `PROFILE_INVALIDATION_CAP`).
- **Generated values are not changes.** A random suffix, a fresh timestamp or a new upload URL for identical content changes every page that renders it: reuse the stored value when the content is the same.
- **In review**, ask of each sync: what does a second run with the same source data trigger?

### Function cost: every request that runs code is billed

On Vercel, Functions are billed per invocation, per CPU millisecond, and per GB-hour of memory while a request is in flight, waiting on I/O included. The proxy (`src/proxy.ts`) runs **before** the CDN cache: a page served from the CDN or ISR cache still costs one invocation per view if the proxy matches it.

- **The proxy matcher is an allowlist.** `config.matcher` lists only the paths the proxy acts on, and a query-dependent redirect or rewrite matches only when its query key is present (`has: [{ type: "query", key }]`), so the bare page stays out. A new proxy branch adds its paths there and a case to `src/proxy-matcher.test.ts`, which also checks that cached pages stay outside. Never widen it to "every page".
- **Static routing before code.** A redirect, a rewrite or a response header that does not depend on a secret, a session or a database read goes in `next.config.ts` (`redirects`, `rewrites`, `headers`). The CDN applies those without running anything.
- **A page does not read its query.** A view that depends on the query gets its own route segment, reached by an internal rewrite, so the page itself stays cached (see `departement-communes.ts`, `affaires-listing.ts`, `comparison-rewrite.ts`).
- **Metadata stays in `<head>` for everyone** through `htmlLimitedBots` in `next.config.ts`, not through a request rewrite in the proxy.
- **Long-lived responses are opt-in.** A stream (SSE, a streamed chat, an MCP `GET`) holds an instance and its memory until it closes. Open one only when the client uses it, and answer `405` otherwise.
- **A route that can run long states its bound.** Set `export const maxDuration` on routes that legitimately exceed the project default, and give outbound calls a timeout, so a hung upstream does not hold an instance.
- **Background jobs read in batches.** One query per row inside a loop over thousands of rows keeps an instance alive for minutes; read the rows a batch needs in one query.
- **In review**, ask of each new route or proxy branch: does it run on a page view that the cache could have answered?

### Plan for content growth

Every list on a public page grows: affairs, dossiers communs, measures, fact-checks, press, amendments. A design that reads well with today's ten items must still read well, load fast and stay crawlable with a hundred times more. Before shipping a page, a section or a data function:

- **Measure, then project.** Count the rows on production today and the rows added in the last 30 days, and write in the PR what the page looks like at ten and a hundred times that volume.
- **A section above the main content is bounded.** A landing shows a fixed handful (most recent, or a count anyone can check) and links to a dedicated page with the rest, so the main list never moves down as content arrives. Example: the dossiers communs on `/affaires` (`FEATURED_AFFAIR_CASES`, full list on `/affaires/dossiers`).
- **Every query that feeds a page has a bound**: `take`, a page, a filter whose cardinality is known, or a comment naming the volume at which it stops being acceptable. An unbounded `findMany` without such a comment is a bug.
- **Watch the document weight.** Google reads the first 2 MB of an HTML document, and everything rendered by a server component is sent twice (HTML and RSC payload). A list that renders every item, even folded in `<details>`, must state its ceiling and its plan past it (split by letter, by period, by theme, never by `?page=` alone since `?page=` is crawl-blocked).
- **Name the threshold in code.** Put the limits in named constants next to the rule that uses them, with the date and the volume measured, so the next change knows when to revisit.

### Indexation / SEO doctrine

Index the pages that carry real content; keep thin, duplicate, or utility surfaces out of the index without blocking discovery (`noindex,follow`). Crawl blocking is a separate and stronger tool with its own preconditions, see below. The rules are pure and centralised so they stay testable and the sitemap cannot drift from them.

- **Indexable**: bare listings (`/affaires`, `/politiques`, `/parlement/votes`, `/parlement/dossiers`), rich politician profiles, significant communes, intercommunalities whose council is in the national register of elected officials, cantons with results and a councillor in that register, dossier detail pages that carry a vote, an amendment, an adoption, a published programme measure or a second reading stage, and scrutin detail pages that either decide a text (vote solennel, motion), are an article vote attached to a dossier or on a sole article, or carry an editorial signal.
- **`noindex,follow`**: utility-filtered or paginated listing variants; thin politician profiles (no significant mandate, affair, fact-check, declaration, or biography; a deputy mandate alone is not a significant mandate, so a former deputy without biography stays out until the page carries content); small communes; an intercommunality with no council in the register (the Grand Paris EPT), whose page only lists its communes; the accounts sub-page (`/budget`) of a commune or an intercommunality, one series template repeated on thousands of pages; vote date-archive pages (`/parlement/votes/{YYYY-MM-DD}`); a thin profile's own sub-tabs (`/politiques/[slug]/votes` and `/relations`) inherit its verdict, never crawlable on their own; amendment scrutins carrying no editorial signal (no key-vote flag, no citizen impact), which arrive by the thousand and differ from one another by an amendment number; article votes with no dossier, no sole article and no editorial signal, whose page is an official title and a count; dossiers filed and never examined (one reading stage, no vote, amendment, adoption or measure), whose page is a generated summary of the filed text next to a link to the Assemblée. A correct self-canonical does not fix near-duplicate content; only withholding the page does.
- **Presidential candidate fiches are indexable from the declaration** (arbitrated 2026-10-01, reversing policy v1). A fiche used to stay `noindex` until one primary-sourced measure was published, which withheld a page about a declared candidate because of a gap in OUR coverage, and read as a verdict on the candidate. A sourced candidacy now publishes, says in those words that Poligraph has not yet found or processed a programme, and carries the synthesis of the person's record. `isFicheCandidatPublishable` answers whether the page exists; `hasPublishedProgramme` answers what fills it. Accepted cost: a handful of fiches are thinner than the `/politiques/[slug]` they partly duplicate, so check here first if Search Console reports cannibalisation on `/elections/presidentielle-2027/candidats/*`.
- **Single sources of truth**: filter-key perimeters in `listing-filters.ts`; thin-profile thresholds (`SIGNIFICANT_MANDATE_TYPES`, `MAIRE_MIN_COMMUNE_POPULATION`, `MIN_BIOGRAPHY_LENGTH`) in `politician-robots.ts`; commune threshold in `commune-robots.ts`; date-archive rule in `parliament-robots.ts`; scrutin predicate in `scrutin-robots.ts`; dossier predicate in `dossier-robots.ts`; dossier commun predicate in `affair-case-robots.ts`. `src/app/sitemap.ts` imports those constants or mirrors those predicates in SQL, never hardcodes them; where a predicate reads text through `trim()`, the SQL side uses `btrim` so both give the same verdict on whitespace. The profile sub-tabs reuse the same predicate through `politician-index-signals.ts`, a cheap signals loader feeding `politicianRobotsMetadata`, so a tab cannot drift from its profile.
- **Calibrate predicates against production, not intuition**: a signal only discriminates while it stays scarce. Two predicates in this repo shipped keyed on a signal that had become universal and therefore filtered nothing: the politician one on "has a mandate" when every published profile had one (#385), and a first version of the scrutin one on the summary and the approved policy title once the generators had covered practically the whole corpus. Count the verdicts on production data before choosing a threshold, prefer signals that cost a human decision, and re-measure when a generator starts filling one in bulk.
- **Crawl blocking vs `noindex`**: `noindex` and `rel=canonical` are read only after the fetch, so both cost a crawl before they can say anything. That is acceptable for a bounded surface, and not for one that is multiplicative (a facet space combining filter keys grows faster than the content behind it) or that re-runs expensive work on every hit. Those get a `robots.txt` Disallow: the `/parlement/votes` facets (one rule per key from `listing-filters.ts`, scoped to the `?` boundary so the `/themes/[theme]` and `[slug]` routes stay crawlable) and the politician tab deep-links (`?tab=`, `/votes?type=`, client-side views of one document). The feedback form `/signaler` is blocked too: every page links it with its own `?from=`, so it is one on-demand render per page of the site, and it was already noindex; its links carry `rel="nofollow"`. Never crawl-block a surface that earns clicks: the `/affaires/condamnations` facets carry the largest share of the site's organic traffic and are handled by canonical only.
- **Assets**: `opengraph-image` responses carry `X-Robots-Tag: noindex` (`next.config.ts` + `og-image-robots.ts`) **and**, since they dominated crawl for no indexation while re-rendering a full `ImageResponse` each time, a `robots.txt` Disallow for generic user agents. This reverses an earlier "never Disallow them" rule, and two conditions made it safe. Both must hold before doing the same to any asset route. First, the URLs had already left the index through the header: blocking the fetch on a still-indexed URL freezes it there, since Google can no longer read the noindex. Second, `SOCIAL_PREVIEW_USER_AGENTS` gets its own robots.txt group without the rule, so link previews keep resolving their `og:image`. A crawler obeys only the most specific group that names it and ignores every other, so that group has to restate each shared rule it should still follow.
- **Machine endpoints**: everything under `/api` (JSON/CSV exports, the OpenAPI schema) carries `X-Robots-Tag: noindex` (`next.config.ts` + `api-robots.ts`). They are linked from the site and get crawled, but must never rank as pages. Unlike the assets rule above, this stays a header with no `robots.txt` Disallow: the public data API must remain fetchable by anyone, so the crawl cost is accepted. The human-readable docs at `/docs/api` stay indexable.
- **Open Graph**: Next merges metadata shallowly, so a page that writes its own `openGraph` object drops the layout's `og:type`, `og:site_name`, `og:locale` and the image file of its parent segments. Never write the object by hand: call `openGraph()` from `src/lib/seo/open-graph.ts`, with `SEGMENT_IMAGE_FILE` when the page has an `opengraph-image.tsx` next to it. A page with no block inherits the layout's, whose `url: "./"` resolves to the page's own path. Enforced by `src/lib/seo/__tests__/open-graph.test.ts`.
- **A link exists only in the server HTML**: a list held in client state (ten rows then "voir plus", a tab read from `?type=`) links nothing for a crawler, and `?page=` is crawl-blocked, so pagination is not a path either. That left most scrutins with no inbound link. Long lists render every link on the server, folded with `<details>` and written as plain rows (`ScrutinLinkList`) to keep the page light. The monthly archives (`/parlement/votes/archives/[annee]/[mois]`, indexable, in the sitemap, linked from the footer) are the path to old scrutins: a month lists its sitting days and its scrutins on a text, a day lists everything including the amendments.
- **Enforcement**: `src/lib/seo/__tests__/indexation-doctrine.test.ts` fails in CI if a strong page turns noindex, a thin one turns indexable, a filter key disappears, or the sitemap stops sharing the thresholds. `src/app/__tests__/robots.test.ts` covers the generated `robots.txt`, including that no rule reaches an indexable route and that the social group keeps the shared rules. Ship every SEO change with a code comment and a case in those tests. A guard that greps a source file must scope the match to the code, comments stripped: matching the whole file lets a signal named in the surrounding prose keep the guard green after the rule dropped it.
- **Private data stays private**: Search Console figures, query strings, and per-entity analysis live in `docs/search-console/` (gitignored) or Notion, never in the repo.

---

## 6. Code conventions

### Naming: French for the domain, English for code

| What               | Language                    | Example                                                     |
| ------------------ | --------------------------- | ----------------------------------------------------------- |
| Domain nouns       | French                      | `depute`, `maire`, `scrutin`, `affaire`, `parti`, `commune` |
| Programming verbs  | English                     | `sync*`, `get*`, `fetch*`, `create*`                        |
| Compound names     | English verb + French noun  | `syncDeputes()`, `getMaires()`                              |
| Prisma enum values | French SCREAMING_SNAKE_CASE | `DEPUTE`, `MAIRE`, `FONDATEUR`                              |
| URL paths          | See `src/config/routes.ts`  | `/parlement/votes/[slug]`                                   |
| File names         | French domain nouns         | `deputes.ts`, `scrutins.ts`                                 |
| npm scripts        | French domain nouns         | `sync:scrutins-an`                                          |

When unsure: if the noun is specific to French politics, law, or administration, use French. Generic programming terms stay English.

### Formatting

- Prettier: 100 char width, 2-space indent, double quotes, trailing commas (es5), semicolons.
- ESLint: `next/core-web-vitals` + prettier. Unused vars with `_` prefix allowed. `no-console` is a warning (disabled in `api/`, `services/`, `lib/`, `sync/`).
- Pre-commit: `lint-staged` runs ESLint fix + Prettier on staged files. Do not skip hooks.
- Comments explain a non-obvious invariant or constraint. Do not narrate the diff, the former
  implementation, or code that is already self-explanatory.

### Writing method

Six principles, for any change, human or AI. They come from the debt most often found in this repository: the same mechanism rewritten file by file, a check present in one place and missing in the next.

1. **Reuse before you write.** Search for an existing hook, wrapper or helper before adding one. If it does not fit, extend it with its tests; never fork it. Two implementations of one mechanism will diverge.
2. **Shared code owns the mechanism, the caller owns the policy.** A shared module handles timing, cancellation, authentication, validation or error shape. What to fetch, filter and display stays with the caller.
3. **Distrust every boundary.** Anything arriving from outside the process (request, server action argument, external response, file, environment) is `unknown` until a schema has parsed it. A TypeScript type is not a runtime check.
4. **Design async code for reordering and failure.** Assume the previous request can answer last and the network can fail. Only the latest answer may change state, and loading, error and empty states are part of the feature.
5. **Keep dependencies one-way and responsibilities single.** Lower layers never import upper ones, types live with their domain rather than where they were first needed, and a file that does several jobs gets split.
6. **Fix the class, not the instance.** When you fix a bug, look for the same pattern elsewhere and fix it or list it in the PR. When a rule must be enforced, prefer the lightest standard tool (ESLint, import graph) over a bespoke test.

### Language rules for user-facing text

- French for all UI and content, English for code.
- **Always use real UTF-8 accents** in JSX text: `é`, `è`, `à`, `ê`, `ô`, `ç`, `ù`, `î`, `û`, `ë`. Never `\u00e9` escapes in JSX (treated as literal). Double-check every French string before committing. Common mistakes: `egalement` -> `également`, `elus` -> `élus`, `deputes` -> `députés`, `criteres` -> `critères`, `resultats` -> `résultats`.
- ESLint `react/no-unescaped-entities` forbids `'` in JSX: write `d{"'"}activité`, not `d'activité`.
- **No em dashes (—) or en dashes (–)** in generated content, commit messages, or UI text. They are the number-one AI-detection marker. Use commas, colons, parentheses, or regular hyphens.
- **No stereotypical transitions** in editorial content: `en outre`, `par ailleurs`, `il convient de noter`, `dans le cadre de`, `au sein de`. Vary sentence length. Prefer active voice and concrete verbs.

### Accessibility (WCAG 2.1 AA minimum)

Every UI element must be usable by keyboard, screen reader, and touch. Check before committing, not after.

- **Touch targets**: at least 44x44 px on mobile for interactive elements. Icon-only links: wrap in `inline-flex items-center justify-center h-9 w-9` minimum (36 px). Never ship bare `h-4 w-4` icons as standalone targets.
- **Icon-only controls** must have both `aria-label` (French, descriptive) and `title`. Decorative icons inside labeled parents: `aria-hidden="true"`.
- **Images**: all `<img>` need a descriptive `alt`. Decorative: `alt=""`.
- **Color contrast**: 4.5:1 for text, 3:1 for UI components. Test `text-muted-foreground` on any non-white background.
- **Keyboard navigation**: all interactive elements focusable and operable by keyboard. Do not remove the focus outline.
- **Semantic HTML**: `<button>` for actions, `<a>` for navigation. Never `<div onClick>`.
- **External links**: always `target="_blank" rel="noopener noreferrer"` and mention external destination in `aria-label` when not obvious.
- **Form inputs**: visible `<label>` or `aria-label`. Errors associated via `aria-describedby`.
- **Motion**: respect `prefers-reduced-motion`.

### Security (OWASP-hardened, security-first)

Mindset: AI-generated code ships vulnerabilities by default. Validate at every boundary, trust nothing.

- **Input validation**: every POST/PUT/PATCH API route uses a Zod schema via `withValidation(schema)`. Never trust `req.json()`.
- **Admin auth**: `withAdminAuth()` only. Inline `isAuthenticated()` is blocked by CI.
- **RLS** is enabled on every Supabase table, and the hosted Supabase data API grants no access (migration `20260812210000_sec_03_least_privilege_application_grants`). The application reads the database server-side only. RLS is defense in depth, not the primary gate.
- **SQL**: `Prisma.sql` template literals for raw queries. `$executeRawUnsafe` is blocked by CI.
- **XSS**: never `dangerouslySetInnerHTML` with user input. The Markdown component escapes HTML first.
- **Secrets**: never in `NEXT_PUBLIC_*`. Server-side only.
- **CSP**: `unsafe-eval` dev-only. HSTS, X-Frame-Options DENY, X-Content-Type-Options nosniff in production.
- **AI prompts**: always sanitize DB content before interpolation. Pattern: `sanitize = (s) => s.replace(/["\n\r]/g, " ").slice(0, 200)`. Use XML delimiters (`<votes>`, `<donnees>`) around interpolated content. Use `callAnthropic()` from `@/lib/api/anthropic`, not the SDK directly.
- **Rate limiting**: tiered, in `src/proxy.ts` (see API route patterns above).
- **Audit log**: all admin mutations write to `db.auditLog` with action, entityType, entityId, changes, IP, user-agent.
- **Judicial fields** default to the most conservative value: `involvement: "MENTIONED_ONLY"`.
- **Factcheck queries** must filter by `FACTCHECK_ALLOWED_SOURCES` from `@/config/labels`.

### Threat model checklist (before shipping a feature)

Typical AI-code vulnerabilities are not classic SQL injection. They are:

1. Broken access control on endpoints (check every protected route, every protected action).
2. IDOR (never expose sequential IDs, always verify ownership server-side).
3. Stored XSS (sanitize every user input with DOMPurify, strict CSP).
4. SSRF (whitelist outbound URLs, block loopback and private ranges).
5. Path traversal (never interpolate user input into file paths).
6. Command injection (never pass user input to exec/spawn without escape).
7. CORS (never allow all origins on an endpoint that also has an unauthenticated mode).
8. Cross-file business-logic authorization bugs (the most dangerous, least caught class).

### Before opening a pull request

Run an independent review of the full diff before the PR exists: a reviewer that reads the code
without the author's explanation, then fix what it finds in the same branch. Automated reviewers
on the PR are a safety net, not the first reader. The review walks through these questions, which
cover the defects reviews on this repository most often catch:

1. **Cache and downstream.** Which tags does each new reader attach, and which write purges them?
   A reader shown on every page of a corpus never takes a corpus-wide tag before its empty check.
   A rename, a withdrawal or a change of attribution reaches every cached view that displays it
   (profile snapshot, dossier, alias URL), and only those. What does a second run on identical
   input trigger?
2. **One predicate per verdict.** Publication, indexation and "public politician" checks come from
   the existing predicate, never a local copy. The page, the sitemap, internal links and counts
   give the same verdict on the same row, including rows written under an older rule.
3. **Bounds and limits.** Test each limit, quota and page boundary at exactly the limit and one
   past it. Sort before `take`/`LIMIT` when the spec says "most recent". A batch that exceeds a
   quota is refused whole, never silently truncated, and is checked against the remaining
   allowance, not the stored count alone.
4. **Wording matches the data.** Every label, heading and meta description states no more than the
   stored field establishes (a part of a text is not the whole text, a pending status is not a
   closed one, a rule that depends on the calendar is not "in force" forever). Every displayed
   claim carries a source link and a date.
5. **Scope stays consistent.** Totals in the title, the meta description, the subtitle and the list
   count the same corpus (same legislature, same chamber, same period).
6. **External data fails loudly.** A parser rejects a missing or renamed field instead of
   defaulting it to empty or zero, before any write. Encoded text (HTML entities, `&nbsp;`) is
   decoded before any filter that matches on it. An ambiguous reference (legislature, homonym)
   is left unlinked.
7. **Identity and atomicity.** A deduplication key holds only stable identifying fields (official
   id, source URL), and both name orders resolve to the same key. A resubmission that corrects
   another field (a date, a title) still reaches review, including after a rejection: compare it on
   every field it changes instead of discarding it as already known. A creation and its audit row commit in one
   transaction. A client calling a server action handles a rejection, not only `{ ok: false }`.

State in the PR description that this review ran and what it changed.

---

## 7. AI-specific guardrails

These rules apply to AI assistants specifically when generating code, queries, or prompts for this project.

### You must never

- **Generate biographical claims about real people freehand.** Biographies are derived from structured Wikidata, then human-validated. If asked to write a politician's bio, refuse and point to the Wikidata pipeline.
- **Insert numerical facts into biographies or editorial content** (vote counts, participation rates, number of declarations). Those are rendered live by page components. A biography with a hard-coded number is stale the day it is written.
- **Infer motive or intent** from judicial affairs, votes, or declarations. Report facts and sources only.
- **Write party-asymmetric logic.** No conditional branching on party name for editorial treatment.
- **Escalate `Affair.involvement` automatically.** The default `MENTIONED_ONLY` exists to protect the presumption of innocence. Only human moderators can upgrade involvement.
- **Auto-link politicians to affairs below threshold.** The resolver returns `SAME / UNDECIDED / NO_MATCH`. Only `SAME` (>= 0.95 for identity, above `SAME_THRESHOLD` for affair-matching) auto-links. `UNDECIDED` requires manual review.
- **Publish a judicial affair outside the guard (RGPD art. 10).** Never write `publicationStatus: "PUBLISHED"` on `Affair` directly. The only path to publication is `assertPublishable()` in `src/services/affairs/publish-guard.ts`, which requires a source, requires every automated matching decision to be human-validated, and writes `verifiedAt` + `verifiedBy` atomically. A CI guard rejects direct `PUBLISHED` literals; variable-based writes are caught in review.
- **Let an automated pipeline create a non-DRAFT affair.** Press, Wikidata, Wikipedia and any future source create affairs in `DRAFT` only. Publication is always a separate, explicit human action.
- **Let an automated process write onto a published affair.** Enrichment, importers and any model output write on a `DRAFT` only, or file an `AffairUpdateProposal` for human review. A published fiche changes through the admin edit form, never through a script that writes first and asks for review after (RGPD art. 10).
- **Search Judilibre by a person's name.** Removed in #337: the corpus is pseudonymised, and name-based discovery produced 0 affairs over 156 decisions. Judilibre is reached only from a known reference (Judilibre id, ECLI, pourvoi number), it fills a `CourtDecision`, and it never creates or modifies an `Affair`. An architecture test blocks reintroduction.
- **Import data from unverified sources.** Blogs, forums, social media, unverified aggregators are not allowed as primary sources.
- **Add feature flags or compatibility shims** when the code can be changed directly.
- **Use em dashes (—) in any generated content.** Commas, colons, and parentheses do the job.

### You should

- **Read before you edit.** Check `prisma/schema.prisma` before writing `$queryRaw`. Check `src/config/labels.ts` before hard-coding a French string. Check `src/config/wikidata.ts` and run `npm run wikidata:lookup` before fetching a Q-ID via web search.
- **Pair data fixes with regression tests.** If you fix a false-positive mention or a wrong party display, add a test reproducing the bug before implementing the fix.
- **Prefer editing existing files** over creating new ones. Prefer deleting dead code over keeping legacy shims.
- **Use domain helpers**: `getAffairPartyDisplay()`, `getCertaintyLevel()`, `NUANCE_POLITIQUE_MAPPING`, `callAnthropic()`, `withAdminAuth()`, `withValidation()`, `parsePagination()`, `stripMarkdownForCSV()`. They encode editorial and security constraints.
- **Filter affairs through the centralized builders on every public surface.** Web pages, public API routes, CSV/JSON exports and the MCP server must use the where-builders in `src/lib/affairs/public-filters.ts` (`getPublishedAffairWhere`, `getAdverseAffairWhere`, `getMisEnCauseWhere`, `getFavorableOutcomeWhere`) and the per-role counters in `affair-counts.ts`. Never hand-roll a `publicationStatus`/status filter in a public surface: the MCP server consumes the public API and inherits its filters, so no judicial data leaks through a side door. Methodology is documented in `/methodologie` and the RGPD art. 10 measures in `docs/LEGAL.md` §7.
- **Default to small commits.** Under 400 changed lines per commit when possible. Split large features into schema, service, UI commits.
- **Write tests for every new service, data function, or pure utility** added by a `feat()` commit. Reference examples: `resolver.test.ts`, `hatvp-xml.test.ts`, `confidence.test.ts`.

### Explain-without-looking checkpoint

Before committing AI-generated code, you (the human reviewing the AI output) should be able to describe what the code does and why, without re-reading it. If not, you haven't reviewed it; you've accepted it. Send it back for a smaller chunk.

---

## 8. Non-obvious gotchas

These are scar-tissue lessons. Reading them costs thirty seconds; rediscovering them costs hours.

### Next.js 16 and App Router

- **`permanentRedirect()` in a page renders an HTML meta-refresh shell, not an HTTP 308.** For citation resolvers, URL shorteners, or crawler-facing redirects, use a Route Handler (`route.ts` returning `Response.redirect(url, 308)`).
- **`generateStaticParams` with `searchParams` and `useCache: true` crashes** with `DYNAMIC_SERVER_USAGE`. Use `revalidate = N` alone for ISR on dynamic pages.
- **ISR pages prerender at build time.** If the DB is unreachable during build, pages render empty. Vercel env vars must be set before build.
- **Repeated public images stay optimized.** Do not use `unoptimized` in public app or component
  code. Store unreliable remote assets in Blob rather than serving full originals to every reader.
- **Large link collections do not prefetch by default.** Footer, result grids and directories use
  `prefetch={false}`. The `href` remains in server HTML for readers and crawlers. The same goes for
  a link rendered on every page (header logo): each viewport prefetch is several CDN requests per
  page view, billed past the plan's allowance.
- **Site-wide images are inline or long-cached.** A file from `public/` is served with
  `max-age=0`, so every page view revalidates it. Draw a small mark shown on every page inline (see
  `Logo.tsx`) rather than requesting a file for it.
- **Bound client boundaries to the page's document.** Never load additional datasets for hidden
  panels or pass unbounded corpora into a client component. A politician profile may prerender
  Career, Affairs, Fact-checks and Assets panels already present in its precomputed document,
  without additional SQL reads or changes to indexation. Keep inactive panels `hidden` and
  inaccessible to keyboard and screen readers, measure the resulting HTML size, and verify
  hydration and mobile tab navigation. Votes stay unmounted until selected, with a server-rendered
  link to the dedicated votes route. Give substantial independent sections stable server-rendered URLs.

### Prisma 7

- **The `db` singleton is an extended client.** It auto-generates `publicId` on every `create()` call for 10 entity types via `createPoligraphIdExtension()`. The hook targets `create` only, not `createMany`. Adding a new `publicId` model requires a hook in `src/lib/public-ids/prisma-extension.ts` plus a PostgreSQL sequence.
- **After `prisma generate` with new models, restart the dev server.** The `globalForPrisma` singleton caches the old client; `db.newModel` will be `undefined` until restart.
- **`Prisma.sql` template literals parameterize values as text.** `::uuid` casts in raw SQL VALUES therefore fail. Use individual `db.model.update()` calls with concurrency batching for bulk UUID updates.
- **`{ not: null }` fails on some nullable fields in Prisma 7.** Use `$queryRaw` with `IS NOT NULL`.
- **`Politician.id` is a cuid (TEXT), not a UUID.** Never cast `::uuid` in a `$executeRaw` update against `Politician`; `adapter-pg` rejects with `42883: operator does not exist: text = uuid`. Pattern fix in `scripts/recalculate-prominence.ts`.

### PostgreSQL

- **`SUBSTRING(col FROM '\d+')` silently returns NULL.** POSIX ERE (used by `SUBSTRING`) doesn't support `\d`. Use `[0-9]+`. Always test raw regex patterns in isolation before deploying.
- **`CREATE INDEX CONCURRENTLY` cannot run inside a transaction.** Prisma wraps `$executeRaw` in implicit transactions. Use a direct `pg.Pool` for concurrent index creation (see `scripts/apply-vote-denorm-trigger.ts`).
- **Enum sort order is schema-declaration order**, not domain order. For `AffairStatus` certainty ordering, sort by `severity: "asc"` or use a SQL `CASE`.

### Server/Client boundaries

- **`"use client"` exports cannot be called as functions from server code, only rendered.** Shared constants and pure helpers go in `src/config/`, with no directive.
- **Prisma `Decimal` fields cannot serialize across RSC -> Client.** Convert with `Number()` in the data layer.

### Satori (OG images)

- **Every `<div>` with multiple children must have `display: "flex"`.** Satori does not implement default block layout.
- **Use template literals to concat text**, not JSX fragments. `{a} {b}` creates multiple text nodes and breaks Satori; `` `${a} ${b}` `` works.
- **Test every OG image at `/path/opengraph-image`** before committing.

### Storybook

- **`storybook-static/` is not in `eslint.config` `globalIgnores`.** If you build Storybook locally, `npm run lint` reports thousands of false errors from minified JS. The folder is gitignored, so CI never sees it. Lint specific files, or add the folder to ignores before running a full lint.

### Async jobs

- **Inngest `step.run()` serializes dates as ISO strings.** Rehydrate with `new Date(data.someDate)` in subsequent steps.
- **Parallel sync race conditions**: if a data-fix script runs while a sync process is still active, the sync can reintroduce bad data. Wait for all syncs to finish before running fixes.

### AI SDK streaming

- **`toTextStreamResponse()` silently swallows API errors** and returns HTTP 200 with zero bytes. The chat route (`src/app/api/chat/route.ts`) uses a manual `ReadableStream` with try/catch instead. Do not revert.
- **`TextDecoder` `stream` option goes on the `.decode(value, { stream: true })` call**, not on the constructor.

### Elections and scale

- **500k+ candidacies.** Never load unbounded.
- **`generateStaticParams` with heavy queries = Vercel OOM.** Return `[]` for ISR-only on heavy detail pages.
- **A _list_ is elected at T1, not a commune.** A list wins at T1 only with >50% of votes cast AND votes at least equal to a quarter of registered voters (Code électoral art. L. 262, see `resolvePremierTour` in `src/lib/data/territoires.ts`). `seatsWon > 0` is wrong (proportional seats go to losing lists too).
- **`municipales-2026-resultats` StatsSnapshot is not refreshed by `sync:compute-stats`.** No script under `scripts/` refreshes it (checked 2027-01-02): ask before recomputing it by hand.

### Programmes (politician platforms)

- **Position scale is -3..+3 (Int), not ternary -1/0/1.** Constant: `POSITION_MAX = 3` in `src/lib/programmes/matching.ts`. Radar uses `Math.abs(position) / POSITION_MAX * 100` for display.

### Data quality

- **Always match on ID or code fields, not fuzzy names.** `departmentCode: "42"` not `constituency: { startsWith: "Loire" }` (which matches Loiret and Loir-et-Cher too).
- **French administrative names mismatch.** RNE uses full legal names ("Libert Albanel"); ballot CSVs use short ballot names ("LIBERT"). Handle both variants.
- **Never fallback `affair.partyAtTime || politician.currentParty`.** Use `getAffairPartyDisplay()` which refuses the fallback when the current party was founded after the affair's facts date.
- **The `Elu` column in data.gouv.fr 2026 CSVs is always empty.** Derive `isElected` at T1 from the L. 262 rule above (`pctExpressed > 50` alone ignores the quarter of registered voters; the 2026 importers still use it, 83 lists are affected).

---

## 9. CI pipeline

On push to `main` or `staging`, and on every pull request, around twenty checks run in parallel.
Node 24. Prisma generate runs first in every job. Listed by family, because the individual job
names move:

- **Static**: ESLint, Prettier, TypeScript.
- **Unit Tests**: the full Vitest run, split by file in three parts that run in parallel
  (`Unit Tests (1/3)` to `(3/3)`).
- **Build**: a real `next build`. This is the only job that exercises the production compilation
  path, so a change that typechecks cleanly can still fail here.
- **Architecture guards**: `Architecture` and `React Patterns` run the suites under
  `src/__tests__/architecture/`.
- **PostgreSQL integration**: four suites against a disposable database (dossier aliases and audit
  rollback, election API, presidential measure load reductions, RNE arrondissements).
- **Security**: `Security`, CodeQL, and the `SEC-02` / `SEC-03` / `SEC-06` role, least-privilege
  and function-privilege contracts.
- **Header responsive**: a Playwright check that boots the app. It needs Google Fonts to resolve,
  so a network hiccup fails it with a Turbopack `next/font/google` module-not-found followed by a
  300 s webServer timeout. Re-run it before investigating your own diff.

**Code Quality Guards** (`.github/workflows/code-quality.yml`): grep-based security checks (no npm install, ~6 s). They block:

- `$executeRawUnsafe`
- unsanitized `dangerouslySetInnerHTML`
- `NEXT_PUBLIC_` secrets
- `forwardRef` (deprecated pattern here)
- hardcoded Tailwind color classes (`text-blue-600` etc.)
- inline `parseInt` pagination in API routes
- admin routes without `withAdminAuth`
- unjustified `any` without `eslint-disable`

**Security headers** (`.github/workflows/security-headers.yml`) validates production response headers on every deploy.

If a CI check fails, fix the underlying issue. Never skip hooks with `--no-verify`.

**Workflow secrets live in two places.** Any API key used by a daily-sync script must exist both as a GitHub `production` environment secret and in the `env:` block of `.github/workflows/sync-daily.yml`. A secret defined only on the GitHub side never reaches the runner.

---

## 10. How to get more context

Beyond this file:

- `README.md` — public-facing project description.
- `prisma/schema.prisma` — source of truth for data model.
- `src/config/labels.ts` — ~150 French enum translations, split by domain under `src/config/labels/` and re-exported from this file. Never hard-code a French label.
- `src/config/wikidata.ts` — known Q-IDs.
- `src/config/navigation.ts` — single source of truth for nav.
- `src/config/routes.ts` — parliament section routes.
- `src/config/certainty.ts` — the 4-level certainty hierarchy.
- `src/config/judicial-anchors.ts` — French-vs-foreign judicial indicators used by the resolver.
- `/sources` page — public editorial methodology.
- GitHub Issues — ongoing initiatives, roadmap.

A personal `CLAUDE.local.md` may exist in the working directory with deploy-specific workflows (Vercel aliases, production debugging, local shortcuts). It is gitignored by design. Do not copy its content into this file.

### Agentic remediation findings

When a task carries a `SEC-*`, `CI-*`, `DB-*`, `UX-*`, or `AGENT-*` identifier, read
`docs/audits/security-ux-baseline-2026-08.md` and
`docs/engineering/agentic-remediation.md` before investigating or changing code.

---

## 11. Reporting problems and suggesting changes

If an instruction in this file is wrong, outdated, or in tension with another guideline, open a GitHub issue labeled `docs:agents-md` and propose a concrete replacement. Do not silently work around it.

Project contact: [github.com/ironlam/poligraph/issues](https://github.com/ironlam/poligraph/issues).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
