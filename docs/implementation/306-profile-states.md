# #306 profile states

Started 2026-11-28T17:21:05Z. Branch/target: feat/306-profile-states → release/2.0.0.

## Sources and scope

Read #306 body and all notes, #305 body/notes, linked #240/#253/#269/#282/#296/#304/#317/#318/#329/#330/#332 and notes where retrieved; current profile spec 06 state matrix and automatic-option decisions; AGENTS.md, CLAUDE.md, README, CONTRIBUTING, frontend README, stack decisions, current API implementation #303. The .claude constitution/spec directory is absent in this checkout. Penpot API timed out; visual parity is unverified. No adjacent guidance in the isolated temporary checkout. No production data or infrastructure changed.

Question window: scope defaults to the minimum state integration on the current release branch, not #305's ordinary-profile redesign. #304 frame and #305 normal profile remain separate dependencies. Automatic Timeline content belongs to #329; do not claim to have rebuilt it here. No freshness timestamp is invented and no missing metadata is called stale.

## Requirements

- R1 chain loading and metadata loading separately labelled, layout-matching placeholders.
- R2 absent metadata distinct from failed request; chain identity, figures, Delegate retained.
- R3 malformed metadata has no retry; transient request failure refetches metadata only.
- R4 long content stays within columns; broken picture has initials.
- R5 retired and inactive badges together; existing retired-delegation warning retained.
- R6 script/automatic kinds have no owner controls in any ownership state.
- R7 automatic human-readable name, not-a-person explanation, no copy/participation.
- R8 automatic Profile/Timeline/Delegators only, Votes/Notes redirect; full DRep frame belongs to #304.
- R9 Your DRep only with known current delegation, never inferred from failed/stale lookup.
- R10 definitive missing HTTP 404 before streaming; existing/retired/incomplete 200; upstream failure not 404.

## Contract

MetadataState is a discriminated union: loading, absent, transient/nontransient failed, malformed, present. Only a successful null response means absent; a non-object body means malformed. Transport errors stay errors. Public route preflight must run before Next's ancestor loading boundaries stream a success shell. Metadata is not part of identity existence.

## Guardrails

GitLab autoclose is enabled. Only a non-closing Refs #306 reference will be used; no explicit closing relationship. Remote CI is not watched or manually started. Scoped HTTP transport uses profd2004; no existing checkout or other session resources are touched.

## Implementation and verification

The backend fallback now returns chain identity without waiting for metadata. A missing provider identity is 404; quota, transport and provider errors are 503 with no upstream stack disclosure. An unavailable document is not silently reported absent. Unknown fallback delegator/vote counts are null, not invented zeros.

The profile uses the shared 2.0 Badge, Button, StatePanel and LoadingPlaceholder, semantic content and token utilities. Script/automatic owner suppression applies to the card and the independent layout bar, across ownership states. Known delegation must also have a successful, settled current-delegation query. No freshness note is invented.

Next ancestor loading boundaries can stream 200 before a server component discovers a missing profile. The proxy therefore performs a bounded public identity read first, never forwarding cookies or credentials. Errors render the existing localized system surface through a loopback-only internal status page, then clone that HTML stream with the actual 404/503 status and private/no-store headers. A rewrite alone was tested and did not retain the status, so that discarded approach is not shipped. Rendering failure falls back to a small safe status document, never a success shell. The internal status route is noindex. Correct PORT configuration is required by the existing runtime contract; the local CI runner now passes its chosen port explicitly.

Browser fixtures now provide the server identity read and a loopback-only fixture status controller. Client intercepts alone cannot model pre-JavaScript HTTP status. Profile loading assertions now check the profile-shaped placeholders, not the old directory's three cards. Tests and shell route inventory retain coverage for the internal status route.

- Frontend: 1,382 tests / 159 files; format, typecheck, lint (zero errors, existing warnings) and production Webpack build pass.
- Backend: 685 tests / 63 files with a disposable local PostgreSQL database, no skips; typecheck and build pass. Lint has zero errors and existing warnings.
- Queue: 128 tests / 11 files with the same disposable local PostgreSQL database, no skips; build/lint pass. No queue source changed.
- Activity PostgreSQL/HTTP: 12 tests pass. PostgreSQL quota integration passes.
- Legacy backend E2E command remains red: the commented-out drep-claim file contains no suite, and AppModule health setup times out without its complete app environment. No test was disabled or weakened.
- Production HTTP/browser fixtures: 41 checks passed, including 32 combinations of eight states at 375/1280 px in light/dark, zero document overflow, one H1, retry recovery, delayed details, true 404/503 and automatic redirects. Synthetic fixtures, not live Preview data or real-wallet acceptance.
- Browser-runner contracts: 21 pass. The three missing shard timings were measured and added; no specs were excluded. Existing semantic header/theme selectors were corrected without relaxing their count/colour assertions. The newly merged #296 directory-state tests received their missing guest-wallet/query fixtures; all 26 state assertions remain.
- Full Electron run on the earlier source: 388/392; two Electron CDP snapshot ambiguities and two stale selectors. Chrome on 0776bce2 completes 28 specs / 365 tests without assertion failures, then stalls in the existing session-recovery spec after its first case. The stopped run is incomplete, not green. A bounded isolated video-disabled run checks recovery and remaining wallet specs; see the handoff report for the observed result. Later changes have final package/focused production checks, not a second complete all-spec Chrome pass.
- Inline adversarial review covers all changed code, tests, catalogs and docs with OCR 1.13.13 rules. Malformed optional fields, falsey stored JSON, eager editor conversion, owner-surface duplication, IPFS compatibility, unsafe links and authored heading hierarchy have regression tests. No remaining implementation finding was identified in the delivered slice; the acceptance/integration blockers below remain.

## Remaining integration and acceptance

Do not mark Ready: #304 still owns the full five-tab frame and #305 the ordinary-profile design. This branch filters the existing frame to exactly three automatic links; it does not invent a Notes content route. The automatic Timeline's delegation-only content belongs to #329 and is not rebuilt here. Penpot access timed out, so screenshots/layout checks do not prove visual parity. Translation/community acceptance stays #317; real Preview-wallet and native screen-reader checks stay #318.

GitNexus remote impact was low for metadata queries and unknown for JSX entrypoints; text search verified profile and editor callers. detect_changes cannot read this isolated clone on the remote index, so it was attempted and explicitly unavailable; the actual local diff is reviewed manually, not reported clean by an unrelated index. OCR delegation rules are used for the final review. Remote CI is not checked and no remote job is started, retried or watched. Human jobs only: app-preview after release approval, production after main promotion. Neither was run.

## Closeout decisions

All new state copy uses the profileStates message namespace. The non-English catalogs deliberately contain the English source until #317's translation/community work; this is not translated-language acceptance. Authored metadata stays untouched.

Verification method: production Next standalone process plus synthetic HTTP fixtures. IDs are valid bech32 encodings of deterministic 28-byte credentials; fixtures model absent, transient-failure, malformed, long, retired, script and automatic states. Browser checks assert actual raw HTTP statuses, one H1, document scroll width, retry behaviour and chain-before-detail rendering. Screenshots, result JSON and the temporary orchestrator are retained in the evidence archive; no live wallet or real chain source is substituted by these fixtures.

MR: [!663](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/663), Draft into release/2.0.0. Code was rebased onto bbc23899 before first push; subsequent changes append commits. GitLab reports zero issues in the MR's closing set. Explicit native branch association remains unverified, so only Refs #306 is used. The issue stays open/In Progress; no merge or deployment.

Time: Not logged: fix. Conservative mixed-corrective-work rule for the existing profile's state, metadata and HTTP behaviour. No human review/go-live estimate is billed and no existing timelog is altered.

## Review fixes (28 November 2026)

- `release/2.0.0` was merged in (no rebase) after #310 landed. The owner controls on the new profile now use #310's account-scoped draft store (`useProfileDraft`): the editor opens from a saved draft when there is one, Discard retires it and reports a failure instead of reloading, and the editor/submit modal receive `drepId` and `baseHash`. The old `isUpdating` local-storage flag is gone from this card.
- The pre-render existence read keeps script credentials: `drep_script` and CIP-129 script IDs are looked up as `drep_script…`, and the returned view is compared by credential hash, so an unindexed script DRep is not reported missing through the Blockfrost fallback.
- Client navigations and prefetches (`RSC`, `Next-Router-Prefetch`, `Purpose`/`Sec-Purpose: prefetch`) skip the upstream read; invalid-ID 404 and the automatic-tab redirect still apply. Document requests keep the truthful 404/503.
- Voting power, live stake and delegators use `formatAsCurrency`; non-numeric values show Not available.
