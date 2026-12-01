# Note detail (#347)

Target: `release/2.0.0`. Started 2026-12-01T21:05:09Z.

## Requirements and contracts

- R1: Stable `/dreps/:drep/notes/:note` route, author-bound; no title in address.
- R2: One h1, reading order, original-language content, 720px prose, h4–h6 authored headings.
- R3: Session-protected attachment images/captions and downloadable file rows; safe links with visible host, tags.
- R4: Audience card for each sharing mode; desktop side card and mobile after text.
- R5: Responsive breadcrumbs/back link, wrapping long text, accessible middle-truncated filenames, 28px mobile title.
- R6: Delegator signed-out/signed-in, uniform unavailable, loading and retry states; in-place sign-in preserves route.
- R7: Server metadata/HTML contain no unreadable title/text; no shared personalized cache; session transitions discard stale results.
- R8: English message catalog, shared design tokens/UI SDK, entry links and return context; tests and review.

The API's `/notes/:id/single` returns either a readable note, a `for_delegators` envelope with author only, or 404. Treat invalid payloads/service errors separately from absence. Bind returned author.drepId to the requested profile's public numeric ID **before** rendering any fields. Restricted envelopes are projected to author only at the data boundary.

The page uses request-local, no-store anonymous server data. API sessions use a host-only `__Host-session1694` cookie; deployment commonly hosts API and Next on different origins. Never forward arbitrary browser cookies or claim a frontend server can read an API-origin cookie. Authenticated reading revalidates in the browser with credentials; server restricted metadata stays generic, even for an authenticated reader. This is deliberately more restrictive than the ticket's session-specific metadata request and needs host/deployment acceptance.

Only safe structured data is retained. Readable content is never seeded into another session's cache. No placeholderData. Session-generation, wallet identity and auth state are independent keys; requests are abortable. Retry and focus revalidation clear restricted content at once; public (`everyone`) text stays in place until the revalidated result replaces it, so returning readers keep their position. Permission decisions are exclusively the API's.

The profile frame is isolated in a route group so detail has neither profile h1 nor tab chrome. Existing URLs remain unchanged. #345 and Timeline entry links already point here.

## Sources and limitations

Read ticket #347 and linked issue descriptions/comments, root AGENTS/CLAUDE/README/CONTRIBUTING, frontend README, stack decisions, spec 08, current note/read/upload contracts, UI SDK installed docs, modern-web-guidance and Penpot API board objects. `.claude` constitution/spec paths referenced by CLAUDE.md do not exist; canonical docs/specs apply. No adjacent applicable project guidance found. GitNexus remote index cannot resolve ProfileFrame; direct import/route review supplements it.

The initial target lacked #344's renderer; the final branch uses its merged implementation. This ticket never reintroduces the legacy DisplayParsedContent path. Reactions/responses #348 and editor/owner actions #349/#351 are out of scope. No deployments, remote CI triggers, merges or issue closure.

## Integration decisions

- #344 merged as !760 during implementation. Final branch rebased onto `52a68067e`; all renderer, upload-contract and packaging copies were discarded in favor of the target's shared `UserMarkdown`. No second renderer or shared-renderer changes remain in this diff.
- The API has no current-delegation display envelope for a denied reader. The signed-in state names the session wallet and says its delegation could not be verified; it never invents or infers a current other DRep. This differs from the requested exact other-DRep sentence and is a remaining contract gap.
- Browser tests use a disposable HTTP fixture API, not RustFS or real wallets. They check raw HTML and metadata, positive public reading, gates, missing/private equivalence, retry, opening sign-in in place, responsive reflow, computed 28px title and axe serious/critical scans. Unit tests cover authenticated transitions and delayed responses. Actual cryptographic sign-in completion, real files/session cookies and final Penpot-native parity remain acceptance work.
- Rendered light/dark screenshots at 1280/768/375 inspected for wrapping, hierarchy and the mobile audience-card order. Native Penpot export comparison was not performed. The source board objects and current spec, rather than a new visual design, governed the layout.

## Review and verification notes

The remote GitNexus index does not see this temporary checkout (detect_changes reports no local diff). Local staged diff and explicit import/route review are authoritative for scope. OCR delegation is used for file coverage, with an inline single-reviewer security/reuse pass.

The full backend suite with isolated PostgreSQL passed 1,192 of 1,194 tests; the two CIP-30 DRep claim failures reproduced on untouched `26617cb32` (22/24 targeted tests pass). No claim code changed. Types, build and the changed dependency-free upload contract's lint/format passed. No database or infrastructure shared with another task was used.

A pre-existing Notes-tab focus test observed DOM content before React's focus effect had flushed under suite load. Its deferred fetch resolution now runs inside async `act`; assertions and timing budgets were not weakened. No production Notes-tab behavior changed.

Final inline review removed nested conditional rendering in the detail state/audience/identity paths and replaced the shortened filename's paragraph label with explicit full screen-reader text. The merged !760 renderer is reused without changes; no independent renderer policy is maintained here.

## Final target refresh

Against `52a68067e` after merging #344 and #412 into the target: 2,708/2,708 frontend tests pass (3 workers), frontend lint/format/application and Cypress types/production build pass. Six browser scenarios plus raw HTML/metadata checks pass, with light/dark captures at 1280, 768 and 375. The backend regression run passes 1,218/1,220 with the same two target claim-proof failures; no backend files remain changed by #347. Backend whole-app e2e and queue checks are not part of this frontend diff and were not claimed. Remote CI is not checked.

Ready remains blocked on the two explicit product-contract deviations (server session-specific metadata and the verified other-DRep denial sentence), live real-wallet/file acceptance, and the known backend baseline failures. No Ready/status/merge/deployment action is performed. Manual CI actions are `app-preview`, main-only `production`, and optional `weblate_screenshots`; none is required just to review the code and none was triggered here.
