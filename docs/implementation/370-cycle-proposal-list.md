# #370 Group/cycle proposal list

Started 2026-12-02T08:34:51Z. Target release/2.0.0. Sources: ticket #370 and all comments (none non-system), dependency #369 and MR !765, design #245, spec09 sections 3/6/13/17 and historical research, AGENTS.md, CLAUDE.md, CONTRIBUTING.md, README, stack spec07, funding registry implementation doc and CI. The referenced .claude constitution/spec templates are absent in this checkout; current docs/specs govern. No parent-local or ignored project guidance exists in this isolated clone.

## Requirements and slices

- R1 Resolve group/cycle against registry, default Intersect/newest position with records; return identities.
- R2 Canonical search/sort/order/page, twelve per page; retire s; group-specific filters with dropped-key reporting; restrict poll sorts.
- R3 onchain linked/not-linked partitions; filtered count separate from whole-cycle onchain and submitted-not-imported totals.
- R4 Rows preserve source titles/vendor, requested/payment availability/provenance, furthest own-cycle step, own action and DRep share; award recipient/transaction and programme support.
- R5 Cycle freshness: closed final, open manual flag, no age threshold; no invented automatic chain comparison.
- R6 Server whole-filtered-cycle CSV shares list sort/filters and prefers measured chain figures over reports, escaping cells and spreadsheet formula prefixes.
- R7 Browser reads through 1694 API; no 10,000-row prefetch or browser CSV assembly; forward group/cycle/onchain and correct address using response metadata.
- R8 Comment/poll-response routes unchanged.

Slices: contract; snapshot normalization/registry validation; list/freshness/CSV backend and tests; client integration/tests; verification/review/docs.

## Decisions and boundaries

Proposal membership is explicit in the curated registry/research, not inferred from years/dates or a cross-cycle upstream search. Lists live as optional proposalList payloads on cycle records, imported via the existing validated seed workflow. An additive migration publishes the frozen Intersect snapshots without changing historical migration inputs. Missing lists answer unavailable, not an empty success for known action-bearing cycles. Groups with no dated cycles return a named no-cycle empty state.

The 19 November research supplies 39/11 Intersect rows; it does not supply their group filter values or off-chain poll results. Do not invent either. Payment links matched by research stay marked matched. Offchain requested amounts remain distinguished from withdrawal-request amounts in notes. Initial missing Amaru/DAO/PRIME dates remain dependency content blockers; generic fixtures exercise those mechanisms, never seed invented dates.

Maintainers edit reviewed catalogue data and run the existing seed CLI to set stale; no admin UI. Closed cycles are final snapshots. No independently comparable live chain feed is introduced, so no automatic stale heuristic is asserted. The source read date is not a last-modified date; source last-modified timestamps are not available, so updatedAt is null and these rows sort stably by identity for that option.

Native linking: project autoclose_referenced_issues is enabled; retain only non-closing Refs and verify related-MR read-back after creation. No closing keyword or native closing workflow.


## Verification and maintenance

The optional proposalList is part of the existing validated catalogue import, with one payload per cycle. It holds source-dated rows and the separately evidenced submitted-not-imported count. Each linked action must belong to that same cycle, every reached step must exist in the cycle, row IDs are unique, and awards have a recipient/distribution transaction but no own action. The service repeats boundary validation before returning rows. A group's default also counts imported rows, even without a governance action. Unknown identities fall back only on this list route and return named corrections; the registry detail route retains its original 404 contract.

The new immutable migration 1796202000000 publishes only the 50 normalized Intersect rows from research-2026-11-19.json. 2025's 155 not-imported submissions is 194 published submissions minus 39 on-chain proposals. 2026's total remains not imported. The mandate is not a proposal row. Category/Committee and poll shares are not in the researched proposal records; no values are invented. The original amount is distinguished in the chain-request figure's note. A shared or non-ADA vendor contract cannot establish this proposal's ADA paid figure, so it remains unavailable. Research-matched action/contract links are visibly matched, never independently verified.

Mapping of researched stages: in 2025, milestone_payments_in_progress maps to milestone-payments; contract_completed and contract_closed_with_cancellations to completion-or-return; treasury_withdrawal_enacted and treasury_withdrawal_not_ratified to treasury-withdrawal. In 2026, treasury_withdrawal_not_ratified maps to stage-3 and contract/payment stages to stage-4. The response label is always read from the selected cycle's steps, not generated from these keys. Status evidence preserves the research stage and any matching caveat. Future imports provide explicit reachedSteps, not a heuristic.

Do not edit either frozen historical catalogue to update sources. Supply a complete reviewed versioned catalogue including proposalList for every cycle being replaced to the existing seed CLI. The seed replaces a supplied cycle record, so omitting proposalList deliberately removes that cycle's list. Preserve it when changing only stale. Closed records stay final snapshots; publishing an editorial correction requires a reviewed catalogue/migration. No live chain comparator or new admin write endpoint exists.

Search/filter form submission replaces the URL and resets page, avoiding character loss from asynchronous router updates on each keystroke. Group selection drops cycle and group filters; cycle selection keeps search and filters. No local-storage list state, no cross-group placeholder rows, no card-level GovTool/poll requests. Source cards are a compatibility consumer for this API, not the complete spec09 redesign, route redirects or proposal-detail build. Unavailable source records never route chain IDs into GovTool's numeric discussion route.

Local verification uses Node 26.13.1 and pnpm 12.21.0. PostgreSQL 17 runs on an isolated local port; tests create/drop random schemas. Focused API/registry/interaction unit, real SQL, migration down/up and HTTP tests pass. Frontend request/download/page/agent tests and six Cypress journeys cover controls, explicit empty/error states, URL correction, keyboard group selection, search and server CSV, plus no overflow at 375/768/1280 in light/dark. Cypress uses explicit source-shaped fixtures, not a claim of live provider acceptance. The future dated cycles are not seeded by those fixtures. See the MR for final full-suite/build counts and any remaining gates.

GitNexus impact reported low for indexed list callers and unknown for the unindexed registry/page. Its remote detect_changes workspace is not this isolated clone and returned no local diff; that is not claimed as local graph verification. The local git diff and caller searches provide the scope check. OCR delegation rules and all changed source/data/test/docs are reviewed inline. No additional review time entry is created for the embedded review.

Manual deployment jobs remain app-preview and production; weblate_screenshots is manual/allow_failure and unrelated. No remote job is triggered, retried, approved or watched.

## Final evidence

At reviewed head 17928c0c, all local checks are green: backend 1,321 unit/SQL tests with every SQL suite enabled; 92 e2e tests, serial to avoid racing whole-app migrations; frontend 2,812 tests; queue 279 tests; six focused Cypress journeys. Backend/frontend formatting, lint and typechecks plus all three builds pass. Lint has existing warnings, not errors. The affected list/registry/interaction suites alone contain 118 passing tests. No tests were skipped to obtain these counts.

For full-app e2e, use separate disposable application and fixture databases and local Redis. Enable ACTIVITY_TEST_DATABASE_URL, NOTES_TEST_DATABASE_URL and TIMELINE_TEST_DATABASE_URL in addition to the feature SQL suites' documented variables. App bootstrap needs a generated test-only GOVTOOL_SESSION_ENCRYPTION_KEY, test JWT secret, AUTH_ALLOWED_ORIGINS and an HTTPS PDF_BASE_URL (a loopback unavailable host is sufficient for these tests; no GovTool request is needed). Keep all provider URLs local/unavailable. No production key or database is used. All test infrastructure is removed at closeout.

MR !774 targets release/2.0.0. Native nonclosing association was verified through issue 370's related_merge_requests read-back, and MR 774's closes_issues list was empty. No closing keyword was used. The existing group/cycle source-data limitations are described in the MR, not treated as successful imports. Routine deployment jobs remain untouched. Modern Web Guidance was searched for server-file download patterns; neither focused search yielded an applicable guide, so none is credited as applied.

## Review follow-up

Switching the browser group drops `pollYesShare` and `pollResponses` only when the destination mechanism is not a DRep poll. The API still rejects explicitly requested poll-only sorts for other mechanisms. Compatible sorts and search remain across a group switch; the previous cycle, page and group-specific filters are reset. The page/agent regression covers both rejected sorts and a preserved alphabetical sort, and the Cypress suite includes the keyboard group transition.

For shared-host verification, bound Vitest worker concurrency rather than relaxing timeout assertions. Enable the documented disposable SQL fixture databases before running the backend suite; mandatory timeline/claim suites fail without them. Never use application or production databases for these tests.

Browser checks can use Next's custom-server API with the existing config and a separate `conf.distDir` under ignored `out/` to avoid racing a production build's `.next` directory. Keep that harness disposable. Scope the search to the visible Proposal controls form and select Group by name: a pending route can retain hidden outgoing inputs, and registry controls can arrive after the initial list request.

## Unfunded proposals of the 2025 Cardano Budget

Ekklesia published no amounts for the 2025 ballot. `unfunded-2025-proposals-2026-12-30.json` lists the 155 proposals without a treasury withdrawal and the ada each asked for in GovTool's public archive, matched by exact title ignoring case and punctuation. 147 have an amount; seven are not in the archive under the same title and one has a zero there, so those eight read "not published".

All 155 were checked by title and amount against the 112 treasury withdrawals on chain on 30 December 2026. None pays them, so their awarded and distributed figures are `not awarded` instead of `not imported`. A proposal that is not in the file keeps `not imported`.

Deploy the frontend before the backend: an older frontend rejects a list that contains `not awarded`.

The 2025 ballot also holds what each proposer wrote on Ekklesia's form. The reader maps its introduction to `upstreamText.summary`, its six answers to `upstreamText.answers` and its links to `upstreamText.links`. Text with an unexpected shape is left out and never drops the proposal. The ballot has no cost breakdown, so that cell still says the text is not imported.
