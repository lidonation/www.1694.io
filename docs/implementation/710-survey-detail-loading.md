# Survey detail navigation (#710)

## Contract

- R1: A slow public detail read shows the localized Survey heading, breadcrumb,
  loading copy and a responsive reserved facts/questions layout before content.
- R2: Public list links keep `prefetch={false}`. Neither rendering nor focusing
  a list link fetches its detail. Keyboard Enter starts the destination read.
- R3: Canonicalization and locale validation remain ahead of the detail boundary.
  Existing unavailable/not-found presentation remains.
- R4: Detail data stays request-time (`no-store`, omitted credentials); viewer
  eligibility remains a browser/session concern. A later document reads afresh.

## Implementation decision

Use an explicit Suspense boundary inside the detail page, after route validation,
not a new route-level `loading.tsx` that would move those checks beneath another
boundary. Only `readSurvey` moves into an async child. The parent survey-list
loader is untouched. Its existing boundary can already commit a 200 before a
canonical redirect, in which case Next carries the redirect in the stream rather
than an HTTP Location header. A survey that could not be read is a page state with
HTTP 200, not a 503.

Since #879 the proxy asks the survey API first whether the survey exists, so a
missing one or an invalid address answers 404 (`surveyRouteResponse`). It waits at
most one second. After that the page renders and shows the placeholder, and a
survey that turns out to be missing has `noindex` but answers 200.

Pending chrome reuses the current detail width, breadcrumb and shared Skeleton
with existing design tokens. No answer/tab controls, fabricated figures, animated
loading effect, or extra live-region announcement appear while pending. New
loading copy in all six catalogs is draft translation, subject to normal review.

## Verification

```sh
pnpm exec vitest run src/tests/components/surveys/SurveyDetailLoading.test.tsx
pnpm test --maxWorkers=4
pnpm lint
pnpm typecheck
pnpm format
NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19474 pnpm build
pnpm exec node scripts/test-survey-loading-browser.mjs
```

The loading runner owns a fixture API 19474 and production listener 19475;
its controls never reach shared databases or the production API. It gates the
server-side read (browser intercepts cannot delay a server fetch), checks the raw
HTTP stream before releasing it, checks redirect/error contracts, and runs real
keyboard activation at 375px in English and Swahili plus the signed-in answer
path. Its spec is under `cypress/dev/` because the control endpoints exist only in
this dedicated harness. The established states spec also covers public
states, Japanese/Swahili detail, and answer-form keyboard behavior. All listeners
are closed by their owning runners.
