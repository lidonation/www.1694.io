# Release 2 dependency refresh (Draft)

## Status and scope

Target: `release/2.0.0`. Audit date: **18 November 2026**. All **152 direct declarations / 104 unique packages** are pinned. **103 unique packages match npm's `latest` tag**; TypeScript is the sole compatibility exception. No retained direct dependency is marked deprecated in that audit. The independent lockfiles were regenerated, not overridden with forced transitive resolutions. On 21 November the lockfiles moved from Yarn to pnpm and Jest gave way to Vitest; that change adds the declarations and the `katex` pin recorded in spec 06's amendment.

The strict frontend preset's **52 React Compiler errors** in existing state/ref code are fixed; lint passes with no rule relaxed. Passing production builds do not substitute for lint (Next 16 no longer runs it in builds). Wallet-extension signing and live-service smoke tests still need human preview QA; no deployment or production service access was performed.

After the audit, the frontend replaced `@emurgo/cardano-serialization-lib-asmjs` with the Mesh packages `@meshsdk/core-cst`, `@meshsdk/transaction` and `@meshsdk/common` 1.9.1 (npm `latest` on 21 November 2026), which `@meshsdk/core` already installed; the counts above predate that change.

## Version baseline

| Package                      | Selected version |
| ---------------------------- | ---------------- |
| `next`                       | `16.4.6`         |
| `react`                      | `19.3.1`         |
| `@mui/material`              | `9.5.0`          |
| `next-intl`                  | `4.15.1`         |
| `@tanstack/react-query`      | `5.108.0`        |
| `@meshsdk/core`              | `1.9.1`          |
| `@meshsdk/core-cst`          | `1.9.1`          |
| `@meshsdk/transaction`       | `1.9.1`          |
| `@meshsdk/common`            | `1.9.1`          |
| `@nestjs/core`               | `12.5.1`         |
| `typeorm`                    | `1.1.3`          |
| `bullmq`                     | `6.7.7`          |
| `ioredis`                    | `6.0.0`          |
| `vitest`                     | `5.1.1`          |
| `vite` (test transform only) | `8.3.8`          |
| `eslint`                     | `10.15.0`        |
| `typescript`                 | `6.0.3`          |

- Runtime and Node-based CI: **Node 26.13.1 LTS**, with pnpm 12.21.0 (pinned in each `packageManager`; images and CI run `npm install -g pnpm@12.21.0` because Node 26 ships no Corepack). Docker/CI versions are checked against the manifests. Existing Docker 27 tooling is pinned to concrete 27.5.1 tags; other infrastructure versions are not upgraded.
- **Compiler exception:** npm latest is TypeScript 7.0.2, but the current TypeScript ESLint parser supports `>=4.8.4 <6.1.0`. 6.0.3 is the newest supported release; do not force 7 or disable type-aware parsing. Re-audit when the parser supports 7.
- MUI Lab's official `latest` remains a beta; its package is retained for the active timeline components, aligned with MUI 9.
- Next keeps `next build --webpack`; this is not a Turbopack migration. The frontend serialization library has been replaced by MeshSDK, and the Webpack WebAssembly configuration it needed is removed (see spec 06). The current `proxy.js` convention, asynchronous locale configuration and MUI slots/system styles preserve the existing routes/layouts.
- Tests run on Vitest 5 (replacing Jest 30, ts-jest and Next's Jest adapter). ESM-only dependencies load natively. Vite 8's Oxc transform emits Nest's decorator metadata from each service's tsconfig. Vitest APIs are imported explicitly, so no runner globals are typed; Cypress types are checked in their own project, not suppressed. See [spec 06's pnpm/Vitest amendment](specs/06-release2-dependencies.md#amendment-pnpm-and-vitest-21-november-2026) for the strict-install declarations and build-script approvals.
- Explicit `strict: false` in the services preserves their pre-upgrade compiler default; no existing strict flag is relaxed. Full `typecheck` includes tests/scripts, while production builds exclude them. Queue build output remains `dist/src/main.js`; the wider development root permits the quota integration's shared backend migration import.

## Removal audit

- **frontend**: `@babel/core`, `@babel/preset-env`, `@emurgo/cardano-serialization-lib-asmjs` (replaced by MeshSDK), `@mdxeditor/editor`, `@sentry/nextjs`, `@tiptap/core`, `@tiptap/extension-blockquote`, `@tiptap/extension-bold`, `@tiptap/extension-bullet-list`, `@tiptap/extension-code`, `@tiptap/extension-code-block`, `@tiptap/extension-heading`, `@tiptap/extension-highlight`, `@tiptap/extension-image`, `@tiptap/extension-italic`, `@tiptap/extension-link`, `@tiptap/extension-list-item`, `@tiptap/extension-ordered-list`, `@tiptap/extension-strike`, `@tiptap/extension-superscript`, `@tiptap/extension-table`, `@tiptap/extension-table-cell`, `@tiptap/extension-table-header`, `@tiptap/extension-table-row`, `@tiptap/extension-text-style`, `@tiptap/pm`, `@tiptap/react`, `@tiptap/starter-kit`, `@types/js-cookie`, `autoprefixer`, `babel-jest`, `js-cookie`, `react-easy-infinite-scroll-hook`, `react-infinite-scroll-component`, `react-query`.
- **backend**: `@faker-js/faker`, `@nestjs/mapped-types`, `source-map-support`, `ts-loader`.
- **queue-backend**: `@eslint/eslintrc`, `@swc/cli`, `@swc/core`, `source-map-support`, `ts-loader`.

Tiptap was referenced only by an unused editor prop. The only runtime MDX consumer, `PostTextareaInput`, had no callers; live note forms use `MarkdownEditor`, whose formatting, preview and attachment links have a retained regression test. Optional attachment editor methods now use a small vendor-free interface. Sentry was never initialized. The cookie and extra scroll stack had no consumers. The fake-data seeder had no callers/controller endpoint. Babel is replaced by the test runner's own transform (now Vitest); unused compiler/debug adapters are removed. The pnpm/Vitest change also removes `jest`, `ts-jest`, `jest-environment-jsdom`, `@jest/globals`, `@types/jest` and `identity-obj-proxy`.

Keep runtime-loaded packages even without explicit source imports: PostgreSQL, Nest's Express adapter, reflect-metadata, Emotion peers and BullMQ's now-optional **ioredis** driver. The real Redis integration caught that driver requirement; it is declared in both services. `class-transformer` is not among them: Nest only loads it for `ValidationPipe` and `ClassSerializerInterceptor`, which the backend does not use. Request validation is Zod ([backend request validation](specs/backend-request-validation.md)).

## Verification commands

Use Node 26.13.1 and pnpm 12.21.0. Installs need no production secrets. pnpm's content-addressed store is safe to share between simultaneous installs.

```sh
for app in frontend backend queue-backend; do
  (cd "$app" && CYPRESS_INSTALL_BINARY=0 pnpm install --frozen-lockfile && pnpm typecheck && pnpm test --maxWorkers=6)
done
(cd backend && pnpm lint && pnpm build:prod)
(cd queue-backend && pnpm lint && pnpm build)
(cd frontend && pnpm format && pnpm lint && pnpm build)
node --test --test-concurrency=6 ci/tests/scheduler-migration.test.mjs
python3 ci/tests/image-builds.test.py
```

Frontend `pnpm lint` reports 0 errors. The optional native `chacha-native` build, which failed harmlessly under Yarn, is denied in `allowBuilds` (its JavaScript fallback was already the one in use); every other lifecycle script is either approved or the install fails. No ignore-engine flags or new test skips are used.

The real PostgreSQL/BullMQ tests require **dedicated local or CI services** (never deployed databases):

```sh
QUOTA_TEST_DB_URL=postgres://postgres@127.0.0.1:55439/postgres pnpm --dir queue-backend exec ts-node test/quota.integration.ts
QUOTA_TEST_REDIS_HOST=127.0.0.1 QUOTA_TEST_REDIS_PORT=56439 pnpm --dir queue-backend exec ts-node test/quota-bullmq.integration.ts
```

Verified locally: all three production builds; full package type checks; service lint; unit tests; actual PostgreSQL atomic admissions, headroom, UTC resets, multi-day resume, coalescing and writer exclusion; actual BullMQ same-job deferral with one attempt; five real BullMQ 5-to-6 scheduler conversions and replay, plus preservation/completion of an issued legacy job with staged-run data under BullMQ 6; English/German directory browser tests using the production build and stubbed responses. The signing test checks real CSL witness CBOR round-trips and rejects a different message. No blockchain transactions were submitted.

For Cypress 16 use `Cypress.expose` / `--expose` only for public URLs, not credentials. The fixture path and paginator shape now match the listing API; interception is registered before navigation. The wallet note-creation browser spec still requires an installed/authorized wallet and is not claimed as verified. Prefer an installed Chrome for future runs; Electron is deprecated upstream.

## Required pre-deployment scheduler conversion

BullMQ 6 removes the old `repeat` API. Existing Redis repeat keys will not magically become the new stable IDs. **Do not overlap old and new workers.**

1. Back up/record existing repeat definitions. Stop **all** queue consumers, including indexers, and keep them stopped throughout conversion.
2. In a one-off environment using the **old BullMQ 5** installation, copy `ci/migrate-repeat-schedulers.mjs` and `queue-backend/src/scheduler/recurring-jobs.json`. Set `BULLMQ_PACKAGE_DIR` to that old package directory, `SCHEDULER_DEFINITIONS` to the copied JSON, and the existing `REDIS_HOST`, `REDIS_PORT`, optional `REDIS_PASSWORD`. Do not put credentials in command arguments or logs.
3. Run `node /path/migrate-repeat-schedulers.mjs` without flags. Inspect the five expected definitions. It is read-only.
4. With workers stopped, set `SCHEDULER_MIGRATION_ACK=workers-stopped` and run `node /path/migrate-repeat-schedulers.mjs --apply`. The helper refuses connected workers/unexpected legacy keys, verifies the new schedule before removing the exact old key, preserves unrelated entries, and is safe to repeat. A partial failure must be retried while workers remain stopped. It intentionally refuses the new BullMQ 6 library.
5. Deploy the reviewed new worker build. Verify one stable scheduler per named queue, the original cron/payload/retention, and successful quota deferral. No SQL migration, Redis purge or new environment setting is required for application runtime.

Rollback after conversion: keep consumers stopped, use the old BullMQ 5 API to remove **only the five verified stable scheduler IDs** (`removeJobScheduler`), then restart the old application, which recreates its old repeat definitions. Do not boot its legacy scheduler alongside the stable definitions. Never flush Redis or remove unrelated/delayed user jobs.

Manual pipeline jobs remain **`app-preview`** and **`production`**. Neither was triggered. Run preview QA, including real wallet connect/signing and queue operations, before production promotion. Remote CI is **not checked**.

## Strict frontend lint (resolved)

The current preset's React Compiler rules first reported 52 errors in existing state/ref code. All are fixed in code, with no rule disabled or downgraded; `pnpm lint` now reports 0 errors (warnings only). The patterns used, for future code:

- Values copied into state by an effect are computed during render (from props, the URL or the query result).
- State seeded from a prop that the user can then edit re-syncs with React's adjust-while-rendering pattern (store the last prop seen; compare during render).
- Window size and the client-mounted flag use `useSyncExternalStore` (`useScreenDimension`, `useIsClient`).
- Refs are read only in effects and event handlers (MUI anchors take a function); the wallet provider updates its latest-wallet ref in an effect.

React Compiler itself is still not enabled. Wallet-extension signing still needs human preview QA.
