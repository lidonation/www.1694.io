# http-client

The one outbound HTTP client for `backend` and `queue-backend`. It holds the shared axios instance, the Redis response cache, the fetch-shaped twin (`outboundFetch`, `upstreamFetch`) and the Redis database layout.

## How the apps use it

The two apps keep separate lockfiles and `node_modules`, so this is not installed as a dependency. Instead, `scripts/sync-shared-packages.mjs` copies `src/` into each app at `src/common/http/shared/`. That copy is gitignored. Each app compiles and tests it as its own source, and imports such as `axios`, `@nestjs/*` and `ioredis` resolve from that app's `node_modules`. That is why this package has no `package.json` dependencies.

The apps' `build`, `start`, `test` and `lint` scripts run the sync first (`pnpm shared`). If your editor shows missing `./shared` imports after you switch branches, run `pnpm shared` in the app.

- Edit files here, never under `*/src/common/http/shared/`, which are overwritten.
- Code here may import only packages that both apps depend on.
- Each app supplies its own per-upstream cache TTLs through `HttpClientModule.forRoot({ upstreamTtls })` (`src/common/http/upstream-ttls.ts` in each app).
- `forRoot` also takes a `store`, to keep answers somewhere other than the shared Redis, and a `gate`, to cap how many calls run at the same time. The public API uses both (`backend/src/public-api/public-api.module.ts`).
- `http-client.spec.ts` runs in both apps' test suites, against each app's dependencies.
- In CI, a change here runs both apps' tests and, on `dev` and `main`, rebuilds and deploys both images.
