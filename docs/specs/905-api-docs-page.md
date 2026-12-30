# The public API's docs page (#905)

`/learn/api` tells developers how to use [`/v1`](901-public-api-contract.md): a short introduction, the terms, and
every endpoint with an example and a form that sends a real request.

## Requirements

- **R1.** The "Reference" layout: a list, the explanation and the examples side by side. On a medium screen the
  examples follow the explanation. On a phone the list opens from a bar that stays at the top and names the section.
- **R2.** The endpoints come from `/v1/openapi.json` of the same deployment. A new one appears without work here.
- **R3.** The colours are our tokens, mapped once, so every theme reaches the reference without a reload.
- **R4.** Only this page loads Scalar, from our own build. Its styles change nothing else.
- **R5.** "Try it" sends a request to the same deployment, without cookies or a key. After a `429` it counts down, and
  then lets you send again.
- **R6.** The introduction covers a first request, calls from a browser, the limits, caching, paging, errors, freshness,
  the values, stake addresses and the terms, in every language. The limits come from `packages/public-api/src/limits.ts`.
- **R7.** With the `public-api` setting off, the page says so and calls nothing.
- **R8.** The footer, the sitemaps, `llms.txt` and the AI agents page link to it.
- **R9.** It works at 375 px, by keyboard and with a screen reader, in both themes.

## What is Scalar's and what is ours

[Scalar](https://github.com/scalar/scalar) draws the list, the explanation and the examples. Four parts are ours,
because Scalar's own do not fit the layout:

| Part | Why |
| --- | --- |
| Introduction | It is translated, and in the page before any script runs |
| "Try it" | Scalar's opens a window over the page, with cookie fields and a link to its own app |
| Countdown | Part of "Try it" |
| Filter above the list | Scalar's search opens a window and leaves the list as it is |

`mountScalar.ts` starts Scalar and offers places for these parts through its plugins and slots. React fills them. Two
of them then move to another place in Scalar's page, found by its class names `introduction-section`,
`operation-layout`, `examples` and `request-card`. **Check these after an update of Scalar.** If a name changes,
"Try it" stays in the middle column and still works.

`frontend/patches/` holds two one-line fixes to Scalar 1.89.0. Check whether a new version still needs them.

- When the page moves while it starts, Scalar can get two readings of whether an endpoint is near the screen. It used
  the older one, and the endpoint stayed empty.
- While you scroll, Scalar puts the endpoint in the address and dropped Next.js's history state. That cancelled a link
  to another page that was still loading.

`spec.ts` changes three things in the document before Scalar shows it. The full one is linked from the page.

- Calls go to the API of the deployment.
- Our introduction replaces the general description.
- The fields of an error are left out of each endpoint, because they are always the same.

## Styles

- `scalar-theme.css` maps Scalar's variables to our tokens. Scalar always runs in its light mode, which has no effect
  once every colour is mapped. A test fails when a new version of Scalar brings a colour that is not.
- `scripts/scope-scalar-styles.cjs` runs in PostCSS on Scalar's stylesheet only. Variables that Scalar sets on the page
  root move to its own element, because some have the names of Tailwind's. Its rules stop at `[data-site-panel]`, so
  our parts keep the site's styles.

Telemetry, the AI agent, the MCP link, the developer tools and the proxy are off.

## Changing the terms

The terms and the changelog are in `apiDocsPage` in `frontend/messages/*.json`. A breaking change is announced in the
changelog there at least 90 days before.

## Test cases

| Requirement | Test |
| --- | --- |
| R1 | Seen in a browser at 1440, 900 and 375 px |
| R2 | `spec.test.ts`, `apiDocsPage.test.tsx` |
| R3, R4 | `apiDocsStyles.test.ts`; seen in a browser |
| R5 | `TryIt.test.tsx`, `spec.test.ts` |
| R6 | `apiDocsPage.test.tsx` |
| R7 | `apiDocsPage.test.tsx` |
| R8 | `llmsTxt.test.ts`, `sitemapMetadata.test.ts`, `queue-backend/src/sitemap/sitemap.spec.ts` |
| R9 | `TryIt.test.tsx`, `EndpointFilter.test.tsx`, `apiDocsPage.test.tsx`, `cypress/e2e/Accessibility/site.cy.ts` |
