# #409 — Global Notes paging and reader lifecycle

Started: 2026-12-02T11:42:27Z. Target: `release/2.0.0`.

## Sources and scope

Issue #409 and its comments; linked #338/#345/#347/#392/#408/#410;
merged design MR !588 and its comments; AGENTS.md, CLAUDE.md, CONTRIBUTING.md,
root/frontend READMEs, spec 07 stack decisions and spec 08 section 3.1;
existing profile-list, detail, session and global-list implementations and CI.
The referenced `.claude` constitution/spec directory is absent in this checkout;
current tracked specs apply. No adjacent project-specific guidance was present
in this run's isolated checkout. The GitNexus index predates #408; unknown
symbols are verified by source call-site search rather than treated as safe.

## Requirements and locked contract

| ID | Requirement |
| --- | --- |
| R1 | `?page=n` restores a prefix of ten-item pages; invalid values mean one, excessive values stop at the available end. Anonymous SSR is bounded and cookie-free. |
| R2 | Older appends without duplicates; a synchronous request lock prevents repeats; failure retains the same audience's list and URL; success focuses the first new card and announces the count. |
| R3 | Load-more replaces history, real page hrefs work without JS, Back restores scroll/focus, detail return distinguishes global/profile and preserves locale/network. |
| R4 | Component-local reader state is partitioned by verified session generation, account, configured network and ownership state. No stake-key permission input or unrestricted placeholder reuse. |
| R5 | Aborts plus generation guards ignore stale completions; focus/visibility/pageshow revalidate restricted cards/counts before redisplay (anonymous public prefixes are re-read only on persisted pageshow, never once per page on every focus); expired or changed sessions cannot repopulate them. Server checks live ownership/delegation on every page. |
| R6 | Stable canonical address, public-only server data and no-store requests; document implementation, stale response handling and outstanding #410 human checks. |

`readGlobalNotesPage(credentials, signal?, page = 1)` reads one validated page.
`GlobalNotesList` extends readable summaries with `loadedPages`. A prefix is
assembled from page one, bounded by the first response's totalPages, rejecting
duplicates, changed totals or inconsistent page metadata. Signed-in continuations
re-read the prefix, so an access reduction replaces rather than appends to the
previous audience. No note data is written to history or storage.

Return context uses only `notesFrom=global`, `notesPage=<positive page>` and
an optional network parameter; detail routes remain canonical without them.
History and a same-tab storage fallback store only the numeric card ID, scroll offset and list address. The fallback survives App Router custom-history rewrites.

## Decisions and release boundaries

- Use the existing shared card and profile-list loading/retry/announcement copy.
- Final native Penpot viewer, complete visual parity, assistive-technology and
  human linguistic approval remain #410; this MR does not activate the footer.
- The network is configured per deployment; wallet network changes invalidate
  the authenticated session. URL network context is preserved, not trusted as
  permission input.
- A failed signed-in refresh cannot prove authorization: clear restricted data
  and personalized totals, rather than preserve a possibly obsolete audience.
- No remote CI monitoring, manual jobs, merge or deployment in this run.

GitNexus detect_changes runs against its hosted indexed checkout, not this isolated
checkout; its zero changes is not verification of this diff. Local git diff and
source call-site review provide the pre-commit scope check.

### Contract refinement: coherent audience snapshots

Every global response includes `readerScope`, a SHA-256 digest of the server
resolved session identity, sorted owned/delegated profile IDs and failure state.
It grants no authority and contains no raw wallet identity. A prefix rejects
mismatched scopes even when readable totals happen to stay equal. Signed-in
reads check the guarded session endpoint before loading and again before
committing a prefix; a changed/expired cookie cannot silently change readers.

## Implementation notes

The global list uses the shared card, URL page parser and established token
classes. The unused legacy cursor-query hook was removed; its placeholder-only
compatibility test is obsolete. The same-reader preservation assertion now lives
in GlobalNotesPage.test.tsx alongside retry, duplicate-click and stale-reader tests.
No test was skipped or weakened. The legacy transport adapter remains tested.

Browser testing exposed two framework-specific lifecycle boundaries: React
Strict Mode/Activity reconnect effects without discarding state, and App Router
navigation may rewrite custom history fields. Mounted/request guards with a
microtask-deferred true-unmount abort preserve active public reads; credentialed
reactivation revalidates before display. The safe position-only storage fallback
and animation-frame restoration keep Back focus and scroll. Temporary diagnostic
attributes and tests were removed; canonical regressions remain in the suite.

No background monitor, remote CI trigger, manual pipeline job, merge or deployment
was run. The backend's readerScope field must be available before frontend rollout;
there are no migrations or new configuration values.

## Final verification and review

Refreshed target: `46ce5d92` on 2 December 2026. Rebase conflict resolution kept
both the concurrently added proposal-record roadmap item and this lifecycle item.
No code conflict, schema migration, deployment or CI configuration change.

| Check | Result |
| --- | --- |
| Frontend Vitest, six workers | 2,920 passed, zero failed |
| Backend Vitest, two workers with isolated PostgreSQL | 1,386 passed, zero failed |
| Backend whole-app e2e, serialized against isolated PostgreSQL/Redis | 95 passed |
| Queue Vitest, six workers | 279 passed |
| Global Notes browser runner, fixture and lifecycle specs | 12 passed |
| Frontend/backend/queue builds | Passed |
| Frontend/backend/queue format, lint and type checks | Passed; existing unrelated lint warnings remain |
| Anonymous raw HTML, six locales, page 2 and excessive-page canonical checks | Passed in browser runner |
| Remote CI | Not checked; no manual trigger/retry/watch |

Unit runs isolate environment from whole-app authentication configuration; they
do not inherit AUTH_NETWORK_ID from e2e. The worker budget was at most eight
concurrent test workers in final verification. Whole-app e2e is serialized to
avoid concurrent initial migration installation in the disposable database.

Inline adversarial review used OCR 1.13.13 rules and the complete target-to-head
diff, including all nine files excluded by OCR's default test/deletion filters.
31 files reviewed, none skipped. A smaller-prefix restoration finding was fixed
with a test first: returning from a twenty-card server opening to page 1 must not
reuse twenty cards. The final review has zero outstanding critical, minor or
reuse findings. No separate review time entry is created by the inline review.

Manual release checklist, untouched by this run:

- `app-preview`, when the release's DEPLOY_WEBSITE gate is enabled. Deploy the
  backend readerScope contract before the matching frontend, then smoke-test
  anonymous/delegator/owner paging and session revocation.
- `production`, only in its configured main-branch release flow; no bypass.
- `weblate_screenshots`, conditionally on the protected release branch, remains
  part of the shared #410 locale/design acceptance, not proof of approval here.
- Retain the disabled footer until #410 has completed native-viewer, final visual,
  assistive-technology and named human locale-review checks.
