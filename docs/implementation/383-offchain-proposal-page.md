# Off-chain proposal page (#383)

Started 2026-12-03T08:24:16Z. Base and target: `release/2.0.0`.

## Requirements

- R1 Anonymous server-rendered identity, proposer text and provenance; record-specific metadata and canonical; distinguish unknown records from failed reads.
- R2 Record-owned group/cycle breadcrumb and badges, one h1, proposer/committee/date, exact GovTool discussion and canonical copy.
- R3 Requested ADA, explicitly USD-denominated proposer amount and contract type; shared missing-public-figure stubs.
- R4 Five h2 body fields in a maximum 720px measure; shared safe Markdown, source text unchanged, cost table total, HTTPS-only supporting links.
- R5 Named response/decision/mandate/onchain/comments slots; mobile response/decision before body; 300/416px sidebar at 1024/1536; labelled TOC at 1536.
- R6 Separate loading, failure/retry, not-found, no-poll, open-only stale, long-content and closed read-only states.
- R7 UI SDK, existing tokens/formatters, English message bundle, accessibility and real-browser verification.

## Sources and decisions

Ticket #383 and discussion, linked #245, #372, #374, #375, #324, #344, #269, #382, #326 and the separate widget owners #381, #384-388. Related #506's submitted-entity line remains separately owned. Root AGENTS/CLAUDE, root/frontend READMEs, CI, stack decisions, budget spec sections 11, 14 and 15 and the existing implementation contracts were consulted. `.spec`, the referenced `.claude` constitution/spec directory and a project-local plan are absent in the clean checkout. The ticket and merged specification govern. No extra project guidance was found in the task directory.

The question window used the ticket's explicit release target and conservative scope: frame/content only, named integration slots, no guessed missing data. Penpot's file API timed out; current board rendering and pixel parity are unverified. The merged specification and existing tokens are the implementation reference. GitNexus resolves the obsolete proposal route, does not index new symbols and rejects this clone as a foreign worktree on detect_changes. Direct imports, route inventories, whole diff and regression tests replace graph coverage; this is not a clean graph result.

## Public read and HTTP behavior

`getProposalDetail` validates and strips public API data. It sends no visitor credentials, follows no redirects, uses no shared cache and bounds each request to five seconds. The React-cached server entry is shared by metadata and page rendering. Numeric aliases normalize leading zeroes; non-numeric IDs use the existing records endpoint. A numeric source failure tries that endpoint too: a known record survives even when its external text is unavailable. Only two confirmed 404s establish that a numeric proposal is absent. A timeout, malformed response or upstream failure is not a 404. Retry retains known identity/text on a subsequent failure and marks it unavailable rather than erasing it.

The locale loading boundary can stream a 200 before `notFound()`. As with the existing governance-action/profile pages, the proxy preflights document GET/HEAD detail requests and uses `renderLoopbackStatus` for real 404/503 responses with the shared shell, noindex and a list exit. 503 includes Retry-After. It never forwards cookies/auth to the public API or loopback renderer. RSC/prefetch bypass this extra lookup; successful HTTP documents do one extra bounded public read, consistent with the established status pattern. The internal status route does not read the proposal until a reader retries. The normal route also calls framework `notFound` for client navigation. Old `/proposals` bookmarks still redirect once, preserving query state.

## Content and integration contract

`ProposalPage` consumes the allowlisted detail plus optional named slots. `action` and `mandateAction` carry presence only, not a second serialized action reader. #384/#381 own the full content of those slots; #385 owns the full decision/poll widget; #386/#387 own responses; #388 owns comments. No mutation or wallet integration is introduced. Closed cycles do not mount an interactive response slot, and stale warnings cannot appear outside open cycles.

Legacy source-only records remain readable without inventing their group/cycle. Raw source text uses only `UserMarkdown` from #344, with no bound uploads: external images load nothing and unsafe HTML appears as typed. The h3 source label preserves the h2-to-h4 outline. The existing cost field is unstructured Markdown, so the semantic table preserves that exact breakdown in one source cell plus the recorded total, not invented line items or parsed financial arithmetic. The USD fact uses the explicitly USD-denominated preferred-currency amount only; conversion direction is not guessed and no market rate is fetched. Missing amounts remain shared stubs, never numeric zero.

GovTool budget discussions retain #324's configured network/handoff contract and use the exact `/budget_discussion/:id` destination, not the general discussion list. The separate helper leaves existing link destinations unchanged. Copy uses the server canonical address without query or fragment and offers selectable text if the clipboard is refused. Dates use the preferences formatter without a fabricated epoch. Catalyst counts are validated before display; availability is not inferred from invalid/empty metrics. Supporting/source links are HTTPS only and disclose the new tab.

## Verification method

Node 26.13.1 and pnpm 12.21.0. Red-first loader/page/status tests, then retained unit/integration tests. Full frontend format/lint/typecheck/unit/build checks; the complete unit runner uses four workers because this shared computer has other active work. Lint's pre-existing warnings outside the changed files remain warnings; no rule, test or CI setting is relaxed.

`pnpm test:proposal-detail-browser` requires a production build with `NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19583` and `NEXT_PUBLIC_NETWORK_ID=0`. It owns local fixture API 19583 and Next 19584, checks anonymous script-stripped HTML and real 404/503 before running the production Cypress spec. It covers five widths (320/768/1024/1280/1536) in both themes, no-poll, safe text/links, exact sidebar widths, overflow, TOC, axe, source failure, retry and bookmark redirect. It starts/stops only its own listeners and never talks to a deployed service.

The development-only `/en/dev/proposal-detail` fixture and `cypress/dev/proposalDetail.cy.ts` cover the 120-character identifier, long title, bounded keyboard-scrollable cost table, slot ordering, loading/failure/not-found/no-poll/closed and axe at 320/768/1024/1536 in both themes. Run with the existing feedback browser runner and `DEV_BROWSER_PATH=/en/dev/proposal-detail DEV_BROWSER_SPEC=cypress/dev/proposalDetail.cy.ts`. The canonical JSON fixture is shared with unit tests and the local HTTP server; `.dev.tsx` is excluded from production.

Two unchanged list suites initially failed because summary cards added articles/headings and seeded cycle detail performs an initial refresh. Their assertions now count proposal-card articles/heading by meaning and compare detail reads before/after filtering, preserving the original guarantees without removing coverage. Route inventories include the new status page and migration tests supply an actual known-source fixture instead of assuming every unreachable ID succeeds.

## Rollout and limits

No migration, secret, environment variable, feature flag or infrastructure change. Existing API origin/network configuration is reused. No deployment or remote CI trigger/watch is authorized. No manual job is required to review this MR. Existing `app-preview`, `production` and optional `weblate_screenshots` remain human-operated and untouched; routine release ops are not billed again. Current Penpot pixel parity, live-provider data and native assistive-technology acceptance remain unverified, with release acceptance owned by #390 and the separate widget tickets.
