# #305 Public profile implementation

Started 2026-11-29T04:04:53Z. Target release/2.0.0 (f4061a4f).

## Sources and contract

Ticket #305 and its comments, linked #240/#253/#282/#294/#295/#303/#304/
#306/#307/#317/#318/#356/#391/#308/#333, repository AGENTS.md, CLAUDE.md,
CONTRIBUTING.md, package README, profile spec 06 and activity spec 07,
shared UI/token documentation and implementations, and #303/#304/#306
implementation notes. The referenced .claude/docs constitution/spec directory
is absent; docs/specs/ui-ux is the merged specification. No applicable adjacent
constitution or .spec was found. Penpot get-file authentication succeeded;
subsequent complete reads timed out. Rendered design parity is not established.

Existing SingleDRep/profile_metrics and DRepParticipation contracts are locked;
no API shape changes. ADA amounts are already ADA except treasury's integer
lovelace strings. Missing historical live stake/delegators remain absent.
Treasury totals remain unavailable when historical completeness cannot be proven;
null is never interpreted as an empty record. No remote data/schema/indexer edits.
Reuse DirectoryDRepId, Badge, UI SDK tooltip, InfoBubble and delegation flow.
Existing ownership and profile-state behavior remains authoritative.

## Requirements and slices

- R1 Identity: original authored name, localized missing-name H1, picture/initials/
  dash, primary CIP-129 and labelled legacy ID with shared copy control.
- R2 Badges and delegation: explicit chain kinds/current delegation; no public
  claim badge; preserve retirement confirmation and independent owner band.
- R3 Figures: locale-aware amounts, missing != zero, hover/focus definitions,
  safe share/change boundary cases; links to Delegators and Votes.
- R4 Participation: one since-registration count/rate/window, unavailable reason,
  decorative bar <=200px, no zero denominator or NaN.
- R5 Authored details: headed known fields, unknown Other details, every reference
  label/address, safe links and source URL, chain/off-chain provenance.
- R6 Treasury: reusable text + decorative ring, sums/counts/shares, zero and
  unavailable states, excluded for automatic/retired; shared keyboard bubble.
- R7 Public SEO: initial identity/biography in server HTML, record description,
  one H1, no public draft/owner data.
- R8 Responsive/accessibility: tokens/no new MUI, 375/768/1280, both themes.

Slices: existing contracts locked here; details/identity; figures/treasury;
server initial render; integrated verification/review.

## Decisions and blockers

Scope question window ended without changes: follow the full ticket. No changes
to owner editing or private drafts. Translation/community and live Preview wallet
acceptance remain #317/#318. Missing historical metrics are upstream limitations,
not fabricated zeros. Structured data is optional and omitted. No merge/deploy.
GitNexus local index rebuilt: DRepProfile/details/picture/participation LOW,
metadata MEDIUM, shared name helper HIGH; preserve shared helper behavior.

## Design readback and review

Recovered Penpot page `15 Profiles` with `get-page` (31,710 objects, 47,234,653
transit bytes). Read the four specified board trees: 1280 light/dark (2247px
height), 768 light and 375 light (3186px height). Their side column has Voting
record above Treasury, then Links and Where this comes from. Added Voting record
using exactly the participation API's closed-action numerator and denominator;
no vote list totals are substituted. Modern Web Guidance `css-layout` shaped the
min-width-zero/wrapping rules. Existing tokens/UI SDK retained.

Remaining design discrepancy: the merged #304 frame still owns the H1 and tabs
above the inner identity/figure content. Statements, links and provenance remain
in one readable details card, not the board's separate side cards. Responsive
functionality is tested, but exact board composition/parity is not accepted.
The live design sample's live-stake percentage compares to voting power, whereas
the later explicit spec says previous live stake: the decided spec wins and an
unknown previous value leaves the change out. No Penpot source was changed.
The treasury explanation follows the exact ratification/enactment rule in the
merged spec; no sample totals or implied history reach real profiles.

Review fixes: prevent nonfinite ratio/change output; validate the participation
window/counts jointly; use explicit conditions rather than nested ternaries;
keep independently loaded metadata in the frame's name; use stored theme setup
and query the intended tooltip rather than all hidden copy tooltips. The first
browser harness listener was IPv6-only; binding 127.0.0.1 fixes local readiness.
A subsequent run confirmed raw biography/provenance/description, all frame tests
and six responsive combinations; two test-selector/hydration failures prompted
stable keyboard queries. Final runs supersede those preliminary results.

The explanation-open board was also read. Its title "What these amounts mean"
and its complete enacted-withdrawals/Yes/No explanation are used, followed by
the later decided registration/ratification rule. The delegate helper copy is
also taken from the board. Six message catalogs carry the same English source
strings for #317 to translate/review; no native-language acceptance is claimed.
Final review found and fixed prototype-key lookup for unknown participation
reasons, with a retained regression. A real Playwright keyboard journey against
the production app confirmed popup Enter/Escape focus return and focus tooltip;
Cypress now uses cy.press instead of synthetic type for the same journey.
A six-worker complete Vitest run had four unrelated 5-second timeout failures
(reader/gallery/conversation). At two workers the full suite passed, without
changing any timeout or skipping coverage. Final fixture and broad runs are
recorded below when complete. No /impeccable-design skill was available.

## Final local closeout

The final focused fixture run reuses the unchanged production application at
`dd28a5fca0cbcf8a0bf518ad5f306e864e041f93` with the final test sources: 20/20
Cypress cases pass (12 frame plus 8 profile), alongside raw server-HTML checks.
`frontend/scripts/profile-keyboard.mjs` uses Chrome DevTools Protocol native
Enter text, Escape and focus assertions after Cypress. It passes treasury popup
activation, dismissal/focus return and voting-power focus definition. Cypress
retains click/Escape and focus coverage; synthetic Enter is not treated as proof
of browser default activation. HTTP, socket connection, command and shutdown
waits are bounded. Temporary Chrome profile cleanup retries five times. The
canonical profile runner still builds the app; only the local verification used
an isolated unchanged binary. No dependency was added.

Frontend's complete unit suite passes 1,614 tests with no failures or skips at
two workers; backend 787 and queue 128 pass with no skips. Final frontend
format/lint/typecheck pass, with existing warnings. Browser runners built the
production frontend successfully. No timeouts were weakened.

The broad non-quarantined browser run is NOT green: it was interrupted after
2,142.1 seconds, beyond the CI 20-minute budget. Twenty-nine of 34 specs finished;
`WalletConnection/sessionEnded.cy.ts` started and one case passed before the
stall; specs 31-34 did not run. Six completed failures were observed: unstubbed
metadata reads in Accessibility light/dark and directory navigation at two
widths, plus Shell's loading marker and Theme's selected-tab color assertion.
Minimal metadata fixtures were added in the two affected suites. A bounded
four-spec rerun finishes with 30/34 cases passing and four failures: Accessibility
loading markers in light/dark, Shell loading marker and Theme tab color. Directory
navigation now passes both widths. These remaining failures block full browser
acceptance; no base execution proved them pre-existing. ProfileNav and
RouteLoading are unchanged from the target, but that alone is not a green base
comparison. No additional full regression run or unrelated redesign was attempted.

All final changed paths were reviewed inline using OCR 1.13.13 delegation rules,
including tests excluded by OCR. No remaining newly introduced code-level finding
was identified; broad browser failures and design/data/live acceptance limits
remain open, not waived. GitNexus's remote index did not contain the new verifier;
local pre-commit scope checking and direct import review constrain it to the
profile browser runner. No remote CI was polled, triggered or retried.

Native association readback includes MR !672 in issue #305's related merge
requests, and the MR closing-issue set is empty. No branch association or closing
directive was added. The issue stays open with status::In Progress and the MR
stays Draft. Manual app-preview and production remain human release operations.

## Authorized review integration

A separate authorized review advanced the remote feature branch to `4da3ee72`.
Its four commits were integrated with a normal merge, without rewriting pushed
history. They share the authored name in lib, round treasury shares, remove
nested display expressions, localize unavailable participation as one message,
and keep descriptions/extension metadata plain text. Added tests cover these
cases. The integrated full frontend suite passes **1,618 tests**, no failures or
skips, at two workers. Integrated format/lint/typecheck pass. The canonical
`pnpm test:profile-browser` full rebuild exits zero with **20 Cypress cases**,
raw HTML assertions and the final native Chrome keyboard verifier. This final
integrated result supersedes the earlier unchanged-binary acceptance count.
The broad suite was not rerun after integration; its four remaining failures
and incomplete coverage above remain unresolved, not assumed repaired.

Implementation time is one conservative 60-minute development entry (contract/
design 12m, profile implementation 22m, tests/review 20m, docs/closeout 6m), with
repeat-review estimate 0m and go-live 0m. Waits and discarded retries are excluded.
The independent review already logged 40m on #305 (entry 1305, development 19m,
review estimate 22m, go-live 0m, rounded down). That entry is not duplicated or
changed; no second human-review estimate is added by implementation closeout.
