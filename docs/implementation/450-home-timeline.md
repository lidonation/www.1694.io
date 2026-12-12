# Home recent activity (#450)

## Contract

[Requirements R1–R7](../specs/450-home-timeline.md) implement issue #450,
UI/UX spec 03 §5.4 and spec 07 §19. Target `release/2.0.0`.

- Home keeps the public API's seven-row limit and ₳500 delegation floor, no
  paging, chips, source line, counts, bundles or delegation-origin context.
- `homeTimelineEntry` and `homeVoteReference` adapt public fields into the shared
  Timeline components. Exact decimal amounts use BigInt rather than Number.
- `getPublicHomeActivity` makes an anonymous, no-store, redirect-rejecting read
  with one five-second budget. A validated success hydrates the existing query
  key; an unavailable or malformed seed does not break Home.
- Optional vote status, verified rationale and note preview are omitted when
  absent. Rationale bodies still use the existing address/hash verification
  endpoint; they never enter the activity API payload.
- The DRep line has a full accessible name and a 44px target. Unnamed identities
  retain their full ID in the DOM and accessible name, with CSS end truncation
  on narrow screens. Parentheses and the separating space match the accessible
  name; hiding the ID from assistive technology would not fix label-in-name.
- Epoch headings and focus clearance are shared with Timeline. The Learn/GovTool
  column sticks 24px from the top only from 1536px.

## Decisions and limits

- Unknown chain epochs and stale Governance Outlook/failed refreshes suppress
  Current epoch; an unknown event epoch remains explicitly unavailable.
- The activity endpoint does not supply epoch boundary dates. Do not infer
  boundaries from event timestamps or fabricate a network genesis; omit that
  optional header range. The profile Timeline retains its supplied ranges.
- Only old-row keys are removed from all six catalogs. Existing shared strings
  are reused, so there are no new translation drafts or glossary exceptions.
- No real-wallet transaction, deployment, native Safari/Firefox or screen-reader
  session was performed. Native-speaker approval remains Weblate work.
- GitNexus's remote graph does not index these frontend components or this
  checkout. Its zero-change answer is not coverage. Direct caller/diff review,
  OCR per-file rules and unchanged Timeline regressions provide local evidence.
- Issue state is not changed through labels. This project's Development board
  uses scoped labels, not a native Status widget supported here.

## Verification

Node 26.13.1, pnpm 12.21.0. Six Vitest workers; backend and queue tests use a
new isolated PostgreSQL 17 cluster, never a shared database.

- Frontend: format, lint (no errors), typecheck; 2,209 unit/component tests.
- Backend: typecheck, lint (no errors), build; 961 tests including SQL coverage.
- Queue: typecheck, lint (no errors), build; 223 tests including claim SQL.
- Production frontend build, script-stripped SSR with all seven profile links;
  17 Home journeys at 320/375/768/1280/1536px, both themes, axe contrast/names,
  sticky push-out and side column, focused-link clearance, loading/error/retry,
  stale/empty states, Preferences times and real Tab source order.
- Existing production Timeline browser suites: 26 journeys, unchanged tests, including the six #330 state journeys after rebasing onto `05799b55`.
- An exploratory broad production glob also selected the developer-only figures
  gallery; its six tests cannot run because `.dev.tsx` routes are excluded from
  production. The designated three production Timeline suites were rerun and
  all 26 passed. No application or test behavior was weakened.
- [Production browser screenshots and regression logs](https://qm.2lovelaces.io/files?file=cf3540b423ac42dda8060f6a71f6d898).

```sh
cd frontend
pnpm format
pnpm lint
pnpm typecheck
pnpm test --maxWorkers=6
pnpm test:home-activity-browser
pnpm test:timeline-browser
```

The Home runner normally starts a local development server. To test a production
build, compile with `NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19450/api`, then run
`HOME_BROWSER_REUSE_BUILD=1 pnpm test:home-activity-browser`. It starts its own
fixture API, strips scripts from the SSR document, and tears down only its own
processes. `HOME_BROWSER_API_PORT` and `HOME_BROWSER_PORT` allow port overrides;
reused production builds must use the same API port at build and run time.

Remote CI is not checked or watched. Manual `app-preview` (when
`DEPLOY_WEBSITE=true`) and `production` (on main, same flag) remain human release
jobs. They were not triggered. No environment variable or migration is added.
