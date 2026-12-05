# Entity dispute form (#513)

Target: `release/2.0.0`. Implements spec 17 section 7.4 using the private,
anonymous-compatible [#509 API](../specs/509-entity-disputes-api.md).

## Contract

`/cardano-treasury-funded-entities/<slug>/dispute` is always noindex. The profile's
last section already links here. Retired slugs preserve the form and locale;
unknown entities return 404 and unavailable reads return 503. A failed read can
retry into the form while preserving a single validated preselected subject.
The status-page loopback forwards no other query values. Changing entity routes resets the form's identity and state.

Five `RadioGroup` choices map to `wrong_managers`, `wrong_detail`, `wrong_wallet`,
`wrong_attribution`, and `other`. Text is nonblank, plain text, at most 10,000
UTF-16 units. Email follows the API's validation and 254-unit cap. Markup remains
literal text, not HTML. The request strips identity and state fields and uses
credentialed POST without requiring a session or initiating sign-in. It sends
only `subject`, `text`, and `email`.

Validation runs on submit with an error summary and per-field messages. The
summary takes focus; editing a field does not move focus. Sending locks controls
and guards against double posts. Failures retain fields in memory, not browser
storage, and do not retry automatically. An ambiguous network result does not
claim that nothing was sent. A 429 displays the server's retry time and counts
down to an explicit retry. The countdown is not repeatedly announced.

Only a valid 201 reference receipt shows success. The success heading takes
focus, followed by private-reference and human-review wording. No public query
cache is changed or invalidated. Returning to the profile does not append a
badge, dispute, count, or allegation. Server-side privacy invariants belong to
#509; this change does not add a public dispute read route.

## Integration limits

The form accepts one `?subject=<known-subject>` parameter. Unknown/repeated values
are ignored. The declined-claim screen in #511 can link to `.../dispute?subject=other`
for "Ask for another look". That screen is not on the target branch at this
implementation's base. No claimant identity is accepted from a URL. The #509 API
also still rejects `claimId` pending genuine declined-claim authorization. This
change does not invent an attachment or mark that end-to-end entry complete.

English is the source; five other locale catalogs contain draft translations.
Community review remains #523. No private draft is saved across refreshes.
Penpot requests timed out, so exact parity with the cited boards is unverified;
layout uses the installed UI SDK, existing components and design tokens.

## Local verification

- The complete frontend suite passes at one worker. The post-rebase run also
  partitions the three existing scan/axe-heavy files (`devComponentsPage`,
  `CipReader`, `valueFormattingGuard`) at one worker and all other files at six
  workers. Their union retains every test. No assertions, timeout settings,
  skips, or CI configuration are weakened.
- `pnpm typecheck`, `pnpm lint`, `pnpm format`, `pnpm build`.
- Build with `NEXT_PUBLIC_NETWORK_ID=0 NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19650`.
- `pnpm test:entity-dispute-browser` starts and stops its own loopback API and
  standalone app on 19650/19651/19653, exercises signed-out sending and unchanged
  profile content, errors, 429, keyboard/focus, noindex, statuses and axe at
  375/1280px in light/dark. POST replies are controlled fixtures, not a live
  database integration. Screenshots are disposable evidence, not source.

No deployment, remote CI monitoring or manual jobs are run. Humans retain the
release's `app-preview`, `production`, and optional `weblate_screenshots` jobs,
trusted-proxy configuration from #509, final smoke test, language review, and
native assistive-technology/design acceptance.

Support checks use separate disposable application and test databases on a
loopback PostgreSQL instance and a private Redis. Apply the existing backend
migrations to the application database before whole-app HTTP tests. Run SQL
unit tests with only their test-database variables, not the HTTP app's provider
settings: some tests intentionally require an unconfigured provider/network.
Whole-app HTTP fixtures require `GOVTOOL_SESSION_ENCRYPTION_KEY` (ephemeral),
`PDF_BASE_URL` (HTTPS), and `CARDANO_NETWORK=mainnet` for the curated mainnet
entity ties. Do not copy deployment secrets into these local fixtures.
