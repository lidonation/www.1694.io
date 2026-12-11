# Group page (#531)

`/[locale]/cardano-mbos-groups/<slug>` is one readable page per directory entry:
identity, relationships, funding for its own work, and "Where this comes from".
It reads `GET /funding-groups/:slug` (#527) and keeps the directory read for
not-found checks, related-group names and the cycle address state from #528.

## What the page shows

- **Identity, in one of two forms**, chosen by the API's `identity.variant`:
  - `entity-linked`: name, kind, funding-role context and "View Cardano Entity
    profile" only. No logo, description or website. Pairings are curated by
    #535; until then every entry answers `standalone`.
  - `standalone`: official logo or the shared neutral placeholder beside the
    name, kind, description, and "Official website (host)" through the shared
    external-link pattern (↗ and "on <host>, opens in a new tab"). No member
    counts or founding dates.
- **Related groups**: "A project of: PRAGMA" on Amaru and "Related project:
  Amaru" on PRAGMA, each an internal link with its own dated source. When the
  target is missing from the directory the relationship links out to its
  external fallback address instead.
- **Funding for own work**, unless the API says `not-applicable` (a sourced
  no-recipient role, as on PRAGMA). Records show the linked proposal/award
  title, Awarded, Paid to recipient and Delivery as separate labels, any
  separately reported figure beside the measured one, dated evidence links, and
  a disclosure with origin, approval process, administrator and recipient. No
  total is summed. `no-verified-records` reads "No verified award records
  loaded" with the API's coverage note, never zero; `read-failed` keeps the rest
  of the page and offers Retry.
- **Where this comes from** (aside): identity source, funding-role evidence,
  the record's sources with check dates, and the coverage limits. Nothing is
  hover-only.

From 1024 px the content and the aside share the grid at about two thirds and
one third; below that the aside follows the content in the DOM and on screen.
The page heading takes focus when the page opens unless something else holds
focus. "All MBOs & Groups" opens the unfiltered directory; Back returns to the
filtered one.

## Boundaries

- The funding process, cycle selector, "dates not confirmed", PRAGMA's panel
  and "View budget records" are #532 ([record](532-group-funding-process.md));
  it replaced the #528 cycle choice.
- TxPipe and every `DEMO-…` figure on the boards are design samples. Nothing is
  seeded; the unit-test recipient is a fictional "Test Cooperative" that lives
  only in `src/tests/components/mboDetailFixtures.ts`.
- `scripts/mbo-detail-fixture.mjs` answers the detail route for browser runs
  from the same catalogue as the directory fixture, with no pairing or
  own-work record invented. The shared browser archive serves it only while a
  spec has switched the Groups fixture on.

## Failure semantics

The API's 404 is the site's not-found page. Any other failed or malformed
detail read (including an answer for a different slug) renders the existing
"Could not load MBOs & Groups" page and is not indexed. A failed directory read
alone does not hide a group whose detail read succeeded; the page is then not
indexed and relationships use their external fallback.

## Verification

From `frontend`: `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test`.
Build with `NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19478 pnpm build`, then
`pnpm test:mbo-directory` runs `cypress/e2e/Groups/directory.cy.ts` and
`cypress/e2e/Groups/detail.cy.ts` against the production server: search
"Amaru" → Amaru → PRAGMA → Back twice restores the query; "All MBOs & Groups"
and Back; external link names and ↗; DOM and visual order at 375, 768, 1023,
1024 and 1536 px. From the repository root, `node --test
ci/tests/browser-runner.test.mjs` covers the opt-in fixture.

## Sources consulted

Ticket #531 and its linked #527, #528, #532, #535; spec 15 §§2, 4.1, 5, 8,
12.1–12.3 and 13.1; the #362 design catalogue and the PRAGMA and TxPipe 1280
boards; AGENTS.md, CLAUDE.md, the installed ui-sdk skill; the #527 API record.
The GitNexus index could not resolve the touched symbols, so direct caller
searches and the full test suite stand in for its impact check. The `.claude`
constitution and spec directory referenced by CLAUDE.md is absent; spec 15 is
the specification. The boards draw a single column; the ticket's two-thirds /
one-third grid from 1024 px is followed.
