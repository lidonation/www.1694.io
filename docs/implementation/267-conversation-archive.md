# CIP-1694 conversation archive

Refs #267. Target: `release/2.0.0`. Started 2026-11-27T10:28:43Z.

## Contract and requirements

- R1: A repeatable, read-only GitHub import retrieves every issue and review comment of cardano-foundation/CIPs PR 380, validates totals, deduplicates by kind + id, and orders by creation time with stable tie-breaking.
- R2: A committed JSON file lives in the backend, not a database. Each record retains author, creation date, body and original URL; review records additionally retain file, current/original lines, commit and reply context. No browser GitHub requests.
- R3: Public `GET /cip1694/history?page=1` uses one-based pages of exactly 20 (short last page, empty beyond end). Invalid or unsafe page numbers return 400. Shape: `{page, pageSize:20, total:753, comments:Comment[]}`. No client-selectable size.
- R4: The reader includes History of the conversation in its contents, with a Closed badge, historical dates/counts, source link and chronological cards showing author/date/markdown and review location.
- R5: Untrusted markdown cannot execute HTML or unsafe URLs; mentions and links are text links, images are links rather than automatic third-party requests.
- R6: Load-more appends without replacing existing cards or jumping the reader, reports remaining count, handles failure/retry and exhaustion, and is keyboard accessible. Server sends only a page, never the full archive to the browser.
- R7: Use existing design tokens/shared controls across narrow/wide layouts, light/dark and locale chrome; retain source language. Remove obsolete ConversationsCard/browser fetch if still present.

## Slices

1. Importer, archive and Nest endpoint (R1–R3).
2. Safe renderer, history UI, contents integration and locale chrome (R4–R7).
3. Browser/regression checks and adversarial review.

## Sources and decisions

Read issue #267 and all system notes, linked #266 and MR !604 (merged), linked downstream scope, root AGENTS/CLAUDE/README/CONTRIBUTING, frontend README, release stack decisions and UI spec 03 section 6.2. `.claude/docs/project-constitution.md` and `.claude/docs/specs` referenced by CLAUDE.md are absent from the checkout. The ticket and committed UI spec are the applicable feature specification. No adjacent project-specific plan was supplied. ui-sdk installed guidance applies; shared Button supplies its behavior.

The old ConversationsCard and browser PR fetch are already removed by the merged reader. No unrelated home/workstream changes. Backend is the archive owner; Next server initial load and same-origin pagination proxy call it, keeping the complete file off the client. No migration, secret or scheduled import is needed.

Question window: full ticket, prescribed target and wording used absent contrary instructions. Penpot get-file timed out twice; live board comparison is unverified, so follow the committed spec and reader's existing 720px column. GitNexus does not contain the merged reader; direct references are checked as fallback, not claimed as graph coverage.

Review diff hunks are intentionally omitted: they repeat ~10.8 MB of source text; file/line/original-line and immutable commit/reply identifiers retain the requested context without inflating every page.

## Import and verification

Run from the repository root with Node 26:

```sh
node scripts/import-cip1694-history.mjs
node scripts/import-cip1694-history.mjs --check
node --test scripts/import-cip1694-history.test.mjs
pnpm --dir backend test --maxWorkers=6
pnpm --dir frontend test --maxWorkers=6
```

The script is read-only on GitHub. Optional `GH_TOKEN` raises the public API quota; it is never needed by the running site. It follows both named and GitHub's canonical repository-id pagination URLs, rejects foreign links/cycles, duplicates, incomplete totals and missing review locations, and atomically replaces the file only after success. `--check` compares the result byte for byte without writing. If GitHub's historical totals change, it stops for investigation rather than silently changing the fixed historical contract. Source counts were 303 and 450 on 27 November 2026. Archive SHA-256: `990697dd2918c7d740c4e15e90d20d7bb2d94de63b7433afb76694a48295a24c`.

Nest imports JSON with `resolveJsonModule`, so both build commands copy it under `dist/src/cip-history/data`; the existing Docker image copies that output. No migration, cron, secret or new environment variable. The Next initial server load and same-origin `/api/cip1694/history?page=...` proxy use the existing `NEXT_PUBLIC_BASE_URL_API`. An unavailable archive shows retry independently of the live document's error state.

The button retains the requested original total of 753 and adds a declining remaining counter. Appending preserves existing nodes and scroll position; focus moves to the first appended article with `preventScroll`. Markdown is memoized by body, avoiding reparsing old comments on every page. Raw HTML is escaped, unsafe schemes are rejected, and remote images become ordinary text links. Archive bodies stay in their original language. Six locale chrome catalogs are draft translations pending community review.

## Evidence and limits

Frontend format, lint (zero errors), application/Cypress types, 619 unit tests and production build pass. Backend format, lint (zero errors), types, production build and 425 tests pass, with four existing skips. The archive HTTP contract is exercised across all 38 pages. The importer has four passing tests using recorded GitHub pages, and a fresh `--check` matches GitHub exactly. Native Chrome Enter and Space append pages without moving scroll position; appended-card focus, all six locales and both-theme 375/1536 layouts were also checked. Rendered screenshots were inspected for hierarchy, wrapping and spacing.

The broader backend e2e suite cannot pass here without its isolated PostgreSQL database/Redis services: activity requires `ACTIVITY_TEST_DATABASE_URL`, the claim e2e file contains no registered test suite, and the generic app boot attempts `web_db`/localhost Redis. No deployed service was touched. Live Penpot board comparison remains blocked by its API timeout. Full screen-reader verification belongs to linked #271; automated axe is not a complete accessibility assessment.

GitNexus reports a low upstream radius for backend AppModule (bootstrap only), but its hosted checkout lacks the merged CipReader and this branch. `detect_changes` therefore reports no changes in its own checkout, not a clean analysis of this isolated branch. Local import/caller tracing and the full diff are the review evidence; OCR v1.13.13 provides per-file rules. Parent work item is null; linked #266 is merged and #271 is downstream accessibility scope. GitLab issue references use `Related to #267`, never a closing keyword; documented non-closing related-MR readback will be checked after creation.

The 1536px browser regression exposed footer scroll anchoring after append. The history component captures the current position just before insertion and restores it in the next animation frame while focusing the first new article without scrolling. This preserves a reader who moved while the request was pending, rather than restoring an old click position.

The full browser run confirmed two inherited CIP tests still asserted the retired hand-written reader title/prose. They now verify the full source renderer, tables/code, canonical title and the separate historical archive instead. The existing `cip-reader.cy.ts` uses a development-only route and remains a separate dev-server check, not a production-page requirement. No quarantine or test rule was weakened.

The shell regression also caught nested header tags in the pre-existing CIP head and the new comment metadata. Both are now plain groups, keeping the project's one-header/main/footer shell invariant. A legacy-fragment browser assertion checks the zero-size alias exists and its real heading is visible, rather than requiring the alias span itself to have dimensions.

A full-suite Home screenshot hit a transient duplicate during Next streaming; its test now waits for the canonical single opening before capturing. The production CIP source fixture has no fenced code, so the source-page smoke test does not invent a code block; renderer unit tests and the existing development preview cover code explicitly.

## Final release integration

Before the first push, rebased onto `09866972` (merged #269 system pages). The only conflict was the two adjacent changelog additions; both were retained. All six upstream locale catalogs were checked recursively for unchanged existing values. Frontend format/lint/types, 619 unit tests and the production build passed again. The full rebased production browser run passed all 276 cases in 20 specs; the development-only reader preview passed 14 cases separately. The earlier 265-case production pass and focused reruns were superseded by this full green run.

Submitted as [MR !610](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/610) into `release/2.0.0`. GitLab related-MR readback includes !610 under exact issue #267, and `closes_issues` is empty. Remote CI is not checked; no manual job was run, nothing merged/deployed. Final inline adversarial review has zero outstanding findings.
