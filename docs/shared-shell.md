# Shared locale shell (#255)

The server locale layout mounts `AppShell` inside the existing providers. It
owns the skip link, existing client Header/Background/Footer, and the one
`main#content`. Pages and nested layouts supply content only. Do not add a
second header, footer, main, Background or shell to a route.

`Container` is a server-compatible div using `.shell-container`. Its minimum
inline margins are 16 px below 768 px, 32 px below 1024 px, 40 px below 1536 px,
and 48 px thereafter. Content caps are 1200 and 1440 px. Classic scrollbar
width is excluded from the layout viewport; the Cypress matrix also measures
the exact 1440/1536 px references without a reserved scrollbar. Legacy reading
and form wrappers keep a 1200 px cap inside the wide grid, rather than
stretching paragraphs. Header/footer redesigns remain #256 and #259.

The five route loading boundaries re-export `RouteLoading`, preserving one
shared loading heading and decorative spinner without duplicating shell markup.

The native skip link is the first focusable item, offscreen until focused. It
targets the programmatically focusable main (`tabIndex={-1}`), without client
handlers. The catch-all route calls `notFound()` inside the locale shell; its
static generation preserves HTTP 404 rather than a streamed HTTP 200. Invalid
locales still use Next.js's top-level fallback, outside the locale contract.

## Verification

Run the documented frontend format, lint, typecheck and Vitest commands.
The retired `cypress/e2e/Shell/layout.cy.ts` checked every production page from `routes.json`
with unavailable API data, the locale not-found, native Tab/Enter, and the
responsive grid. `shellOwnership.test.ts` fails if a page is added without
updating that route matrix. Existing successful profile/list/proposal checks
remain in the Theme, GetDReps and ProposalDetail suites. No API writes or real
wallets are used. Existing browser quarantines remain unchanged.

`cy.assertHeadingHierarchy(documentContent?)` checks page heading order,
marked user-content regions, and dialog title/label contracts. Unit tests cover
both passing and violating documents, including CSS-hidden headings and
independently scoped nested dialogs and user-content regions. Visually hidden
(`sr-only`) headings remain in the outline. The live not-found route uses it now.
It is **not yet a site-wide conformance gate**: current pages still lack h1s,
the existing profile has four tabs rather than the five named in #255, and
user Markdown mapping belongs to #344. Page redesigns #304/#309/#333 and
Markdown #344 must be integrated before enabling it across every successful
route and claiming all heading acceptance criteria complete. No tests are
skipped or quarantined by this change, and the shell adds no page h1.

For a repeatable heading audit, visit each route matrix entry in a local
browser with the same fixture state, record h1–h6 in document order, exclude
hidden/dialog/user-content headings from the page outline, and run the shared
checker. Unavailable-data checks establish shell persistence only, not each
route's successful content or heading compliance.
