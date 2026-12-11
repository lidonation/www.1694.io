# Notes verification checkpoint (#355)

Refs [#355](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/355).
Target: `release/2.0.0`. Status: **incomplete; no release-acceptance claim**.

## Evidence boundary

The source work item is confidential. Its detailed acceptance matrix, deployed
observations and remaining prerequisites belong in audience-restricted evidence,
not this public repository. Private evidence links require existing access and
grant none. A merge of this checkpoint cannot convert unrun checks into passes.

The repository changes are generic verification support only:

- A GET-only Notes API verifier, configured with an operator-provided synthetic
  fixture and session cookies injected through environment variables. It never
  follows redirects or prints note contents/cookies. Missing prerequisites remain
  blocked and produce a nonzero exit; it cannot grant overall product acceptance.
- Nine self-tests, including positive role matrices, a feed longer than 100
  pages, and seeded failures for disclosure, duplicate pages, inconsistent
  aggregates and unavailable answers, each tied to the check it must fail.
- Repair of the authored-Markdown browser regression for the current note and
  response contracts, preserving heading, link and unverified-image assertions.
- An explicit unavailable governance-participation fixture for deletion tests;
  the fail-on-unstubbed-request guard and all deletion assertions remain intact.

No application behavior, schema, runtime configuration, CI, deployment, wallet
transaction or live data is changed. The global Notes footer remains separately
gated by #410; this checkpoint does not activate it. The original NewNote browser
spec already targets the rebuilt editor and is retained without cosmetic changes.

## Commands

```sh
pnpm --dir backend test:notes-verifier
pnpm --dir backend verify:notes-preview
pnpm --dir frontend test:note-browser
pnpm --dir frontend test:note-delete-browser
```

The live verifier is opt-in. `NOTES_PREVIEW_API` defaults to Preview's API;
HTTPS or loopback HTTP only. `NOTES_PREVIEW_FIXTURE` points to an **uncommitted**
JSON fixture. The three role cookies use `NOTES_PREVIEW_NON_DELEGATOR_COOKIE`,
`NOTES_PREVIEW_DELEGATOR_COOKIE` and `NOTES_PREVIEW_OWNER_COOKIE`. Securely inject
values; never paste credentials into a report or commit a fixture from a live
account. The implementation and self-tests define the synthetic input contract.

The verifier exits 1 on failed or blocked observations, 2 on invalid configuration.
A failed check carries a payload-free `reason`: `unexpected response`, `Deadline
exceeded`, `Expected JSON`, `Response too large`, a network error code, or
`request failed`. It never includes URLs, bodies, cookies or assertion values.
It always reports overall acceptance as false: read checks cannot approve writes,
native assistive technology or real-wallet journeys. It is not an automatic CI
or deployment gate and makes no live-state inference from local mocks.

## Local verification and continuation

Local package, HTTP and browser results are recorded in the handoff. Their
fixtures do not establish deployed behavior. Required real-wallet, native-browser,
assistive-technology and storage evidence remains unverified. Keep the MR Draft
and the issue status unchanged until the acceptance requirements are actually met.
Remote CI is not checked. No remote job is triggered, retried, approved or watched.

Shared manual jobs remain operator-owned: `app-preview`, main-only `production`
and optional `weblate_screenshots`. None is needed merely to review this tooling;
none was run, and no new operational step is introduced.
