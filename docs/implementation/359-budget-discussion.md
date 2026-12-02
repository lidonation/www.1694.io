> Maintained successor for authority integration and current operations: [474-budget-authorities.md](474-budget-authorities.md). Historical evidence and limitations below describe !756, not the integrated head.

# #359 — budget discussion contracts

Target: release/2.0.0, initial base 71e62feb; refreshed/rebased onto fc12236d. Not a complete acceptance package.

## Requirements

- R1: Cookie session required on every write, including holders without a claimed profile.
- R2: Rechecked Owner identity and a verified server-held GovTool binding; no browser identities/tokens.
- R3: Voting power from local dreps, not the browser or upstream claims.
- R4: Strict boolean/id/source schemas, stripped unknown fields and a proposal-scoped poll route.
- R5: 50,000-character exact Markdown source, no HTML rendering or image fetching.
- R6: Proposal/poll relation and cycle/poll open checks on each mutation.
- R7: Own-response change/withdrawal, and re-answer after withdrawal while open.
- R8: Uncached session eligibility with flags, reasons and current response.
- R9: Preserve upstream 400/401/403 without logging requests, tokens or bodies.
- R10: All pages of responses, counts and trusted response-time powers from one set, explicit unknowns.
- R11: Changed/withdrawn responses reflected on the next public, revalidated tally read.
- R12: Closed results only from the immutable snapshot, otherwise pending without powers/shares.
- R13: Frontend consumes server totals; no legacy tally hook or voting-power lookup in proposal components.
- R14: Guarded comment uploads, shared quotas, one-time ties, attachment ids and RustFS lifecycle.

## Locked contracts

The existing comment envelope remains `{data:{comment_text,comment_parent_id?}}`.
The URL decides the proposal; supplied proposal/author/power hints are discarded.
Poll POST accepts `{data:{bd_poll_id,vote_result}}`; PUT accepts `{data:{vote_result}}`;
DELETE accepts no identity or response id. IDs are positive decimal strings.

`BudgetSessionContext` is a trusted internal provider supplied by #360 with the Owner
check of #280. It must recheck ownership for each request and return only credentials
verified by the server exchange. Legacy browser-writable OAuth rows and decoded JWT
claims cannot implement this contract. No fallback to those rows is allowed.

`BudgetCycleContext` is supplied by #369. `BudgetSnapshotReader` is supplied by #373.
When either authority is missing, never infer an open cycle or a final result.
Missing session context denies writes and returns GovTool sign-in-needed eligibility.
Missing cycle authority denies writes; a public tally is pending with no powers/shares.
These are integration blockers, not completed ownership, sign-in or snapshot acceptance.

Response-time weights are ADA decimal strings from dreps.voting_power_ada (the #358
lookup), kept separately from untrusted upstream voting power. Unknowns stay unknown.
A withdrawn response leaves no local receipt or historical row. Public tallies must
revalidate every read; eligibility is private/no-store. No in-process stale cache.

## Decisions and blockers

The question window opened at 19:51:11Z on 1 December 2026. Defaults: keep #360/#343/#373
separate, implement independent contracts and tests, remain Draft on missing authorities;
frontend change limited to consuming the server tally, not redesigning #386–#388.
Zod 4 and Vitest override the older class-validator/Jest wording (#400 and spec 07).
The linked .claude constitution/spec locations are absent. Current docs/specs apply.

After the refreshed target merged #343 at fc12236d, its guarded storage/quota route
is present for notes and note responses only. It has no budget-proposal target or
external comment-id binding. R14 remains blocked on that extension and the absent
verified comment authority; no legacy attachment is claimed as tied. #344 owns the renderer; source returned by this API remains untrusted.
#360 has not supplied a trusted session-context provider, #369 has no cycle authority,
and #373 has no snapshot reader on this base. Actual signed-in relay acceptance is
blocked until those providers are registered. Tests with injected providers prove the
consumer contract, not the missing integrations. Do not mark #359 complete or deploy.
Upstream deployed PUT/DELETE behavior remains for Darlington to confirm with Intersect;
no external report or request is sent by this work.

The tally includes total known power and a server-weighted responder list so the
existing breakdown can stop using its browser/GovTool power lookup as well.


## Review and verification notes

The proposal API uses the shared 256 KiB interaction body parser
(`configureInteractionBodies`) before the 50 MB fallback. It accepts 50,000 CJK source
units (about 150 KiB of UTF-8) and refuses larger bodies with 413. No unrelated route
limit changes.

The implemented consumer paths are not acceptance of the missing production providers.
Public reads without cycle authority answer pending and expose no live powers/shares.
The legacy UI's wallet eligibility is not authoritative and remains #386–#388 work.
No external service, wallet or deployment was exercised. A no-session refusal makes no
upstream call; relation/open-poll/own-response checks may make public GovTool reads but
never a mutation on refusal. A literal zero-GovTool-read refusal needs a local poll and
response registry; none is supplied on this target, so that part is an acceptance gap.

The response receipt and remote mutation cannot share a distributed transaction. An
upstream success followed by a local failure must be reconciled by reading eligibility,
not blindly replaying the mutation. Such an unrecorded power remains explicitly unknown.

Test-first proof covers the HTTP boundary and client data source. Additional SQL consumer
tests followed the first service implementation; the concurrency and stale-receipt cases
were separately observed failing before the corresponding fixes. No broader TDD claim.

## Final local verification

Refreshed onto 5e7f0a95, then integrated e41c9bfe with a history-preserving merge
after the first push. Both scoped parsers precede the general fallback. The target's newer public-profile
and Phase 8 verification changes are retained. The final feature code was checked
with Node 26.13.1 and pnpm 12.21.0 against disposable PostgreSQL 17.

- Focused backend: 72 tests pass (13 real JWT/HTTP, 20 SQL consumer cases, 39 existing
  controller/service/validation cases). New client body test and four tally-card tests pass.
- Full backend unit and opt-in SQL fixtures: 1,195 pass, two fail. Both claim-proof and
  claim-service failures reproduce in an untouched fc12236d snapshot; no tests weakened.
- Backend e2e with explicit isolated fixture URLs: five suites pass, 82 tests pass;
  the whole-app health test lacks web_db/Redis, and drep-claim is an existing empty suite.
- Backend format, lint, type check and production build pass; existing warnings remain.
- Full frontend: 2,642 tests pass in 267 files; format, lint and both type checks pass.
  A complete production build passes in 200 seconds. Its frontend input matches the final
  branch; the later closed-comment policy change touches only backend source/tests.
- Whole-diff inline review: 29 files, all reviewed, including five OCR-excluded tests;
  OCR 1.13.13 selects files/rules only. No model delegation, vendored/binary or lockfile change.
  Fixed competing writes, stale receipts, credential aliases, transport ceilings, client
  allow-lists and a closed-poll comment/eligibility mismatch. Remaining acceptance gaps
  are the recorded authorities, renderer/upload integrations and baseline service checks.
- A relation/open-poll/response check can read GovTool but never mutates it on refusal.
  The literal no-GovTool-read refusal needs a local authoritative registry and is not claimed.
- Current comments still use the legacy MarkdownParser. #344's one allow-list renderer
  is not integrated here; the API source/ceiling checks do not prove the page renderer safe.
- Remote CI not checked. No manual jobs triggered, no merge/deployment and no live-wallet test.

## Handoff

Remain Draft and leave #359 open/status unchanged. The production context/cycle/snapshot
providers must be implemented and registered, the comment-upload target and renderer
connected, and the recorded integration acceptance cases completed before Ready.
Apply BudgetResponseWeights1796156001000 before starting this revision; on rollback,
roll back application code first. There is no new runtime environment variable.
Manual jobs left untouched: app-preview, production, optional/allow_failure weblate_screenshots.
Indexer jobs are pipeline-triggered and unrelated.

Not logged: fix. Billed development/review/go-live 0m / 0m / 0m, total 0m. No entry on
issue or MR and no separate review entry. Code goes to one feature branch/MR only.
Temporary clones, fixtures, databases and build computers are removed at closeout;
the remote Draft branch and durable report/log/build inputs are retained as evidence.

## Final target-integration result

These replace the pre-merge counts above: after integrating e41c9bfe, full backend
has 1,224 passing tests and the same two baseline claim failures. Backend e2e still
has five passing suites/82 passing tests, the health-service failure and existing
empty-suite failure. Full frontend has 2,643 passing tests in 268 files. All affected
package format/lint/type checks and production builds pass. The final merged frontend
was rebuilt completely in 240 seconds from the build input plus the exact two-file
release-integration patch; key source hashes match this checkout.

Related-MR API read-back includes !756 and its closing-issue set is empty. This verifies
the nonclosing cross-reference, not a separate Development-panel association. #359
remains open with status::In Progress. Remote CI remains not checked. Draft !756
retains the source branch and all recorded acceptance blockers.
