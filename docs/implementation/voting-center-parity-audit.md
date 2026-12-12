# Voting Center design parity audit

## Scope and evidence

Requested 12 December 2026: compare all Voting Center screens and specifications,
starting with Penpot file 40, and address gaps in one MR. Code baseline: `dev`
`36a77602`. Target: `dev`; no merge, deployment, or real transaction submission.

**This is a partial implementation, not a full-parity sign-off.** All nine design
files were inventoried through the authenticated Penpot API. That establishes
screen coverage and source revisions, not a visual comparison of every board.
The linked file's queue, fee review, role sign-in and signing boards were also
inspected for authored text, dimensions and structure. Native Penpot raster
exports were unavailable through the object-thumbnail read (empty response).
The authenticated native editor loaded and selected the queue board, but its
canvas stayed blank in the captured headless session. This is not a visual pass.

[Complete board inventory](https://qm.2lovelaces.io/files?file=afa40372ba0e4c219950c5f98705704d)
contains each board's ID, name and dimensions, grouped by source file/page.

| File | Revision | Board variants | Implementation mapping |
| --- | ---: | ---: | --- |
| 33 DRep Voting Center | 75 | 582 | `DrepQueue`, `ActionReview`, rationale, vote dialog |
| 34 Delegators | 29 | 430 | governance sign-in/signal flow, note keys |
| 35 Records and matching | 28 | 304 | `DelegatorRecord`, `DrepMatchPanel`, directory matching |
| 36 Moderation, notices, checklist, export | 100 | 418 | note moderation, notifications, checklist and CSV routes |
| 37 Team/script DReps | 87 | 402 | backend team rules and APIs; production team screens absent |
| 38 Ballot and signing | 168 | 352 | `Ballot`, `DrepBatch`, transaction sizing and receipts |
| 39 Registration and GovTool wording | 92 | 530 | `/dreps/register`; chain acceptance not exercised |
| 40 Pools and committee members | 216 | 932 | `RoleAccess`, `RoleBallot`, `RoleSigning`, committee review |
| 41 Pool and network sentiment | 92 | 412 | authenticated sentiment API; newly mounted review panels |
| **Total** | | **4,362** | Inventory only, not 4,362 visual passes |

Contracts: UI/UX specs 19 through 25, especially spec 25 sections 3, 7.3, 7.5,
7.6 and 7.7; shared shell/components spec 03; stack decisions 07; frontend
AGENTS/README. The CLAUDE.md-referenced `.claude/docs/project-constitution.md`
and `.claude/docs/specs` do not exist on this baseline; current specs live in
`docs/specs`. The original question did not establish one issue to update.

## Fixed requirements

| ID | Requirement and change | Regression evidence |
| --- | --- | --- |
| R1 | Ballots persist on the server for DRep, pool and committee identities. Role and credential are both authenticated; missing role remains the legacy DRep contract. Query caches are role-scoped. Removal preserves the saved choice. | `ballot.controller.spec.ts`, existing `ballot.sql.spec.ts`, `RoleBallot.test.tsx`, existing `Ballot.test.tsx` |
| R2 | Role review displays the server's transaction split, live byte limit, overhead/vote segments, fee estimate, survey opt-out and exact survey destination. No client-invented transaction size. | `RoleBallot.test.tsx`, `roleBallot.cy.ts` |
| R3 | A changed ballot or survey destination requires review again. A failed ballot read cannot overwrite saved choices or build. Request cancellation and a synchronous build guard prevent stale/concurrent requests. | `RoleBallot.test.tsx` |
| R4 | Role ballot uses the shared 432px queue column, mobile dock/sheet and existing accessible modal. Action review retains the dock; measured bottom padding protects content. | `roleBallot.cy.ts`, four widths and two themes |
| R5 | Pool and network sentiment are mounted on role action review; network sentiment also appears on DRep action review. Pool/network population bases, exclusions and private-note counts are distinct. Errors and no-survey states never become fabricated zero figures. | `ActionSentiment.test.tsx`, existing `SentimentPanel.test.tsx` |
| R6 | DRep action/rationale pages identify the active voting role. New public strings exist in all six catalogs. | frontend integration and catalog guards |

The role panels reuse `BallotTransaction`, `Modal`, `Checkbox`, `SelectButton`,
`SentimentPanel`, existing tokens and the persistent ballot table. No new table,
migration, deployment flag, external dependency or on-chain builder is introduced.
The sentiment reader remains behind the existing `ACTION_SENTIMENT_READ_ENABLED`
server configuration. This MR does not enable it or claim production data is ready.

## Remaining parity gaps

These findings remain open, not silently counted as implemented. Keep the MR
Draft for the original all-screen request until the remaining scope is agreed or
completed. A passing local suite establishes the changed slice, not all-screen
acceptance.

| ID | Gap | Evidence / prerequisite |
| --- | --- | --- |
| G1 | Team queues, approval/revision/rationale flows, invitations, membership administration, team ballot and multi-signer UI are missing. | No production team frontend routes/components. `docs/implementation/598-team-vote-loop.md` explicitly excludes Team/Signatures UI, CLI joining, full membership administration, Plutus, note keys and notices. `653-committee-teams.md` records integration boundaries. Do not expose an unauthenticated or simulated team UI. |
| G2 | Pool/committee self-pay and donations are not wired into the production signing journey. The new review still honestly says sponsored. | `RoleVoteService.sendBatch` explicitly refuses non-sponsored transactions; current `RoleSigning` has no funding-witness collection stage. A complete wallet-funding/sign-all contract and its security tests are needed, not a decorative fee toggle. |
| G3 | Optional browser role-key signing, sign-in challenge expiry detail, and specific eligibility refusal screens are incomplete. | The role signature API accepts Cardano Signer or CLI witnesses only; the UI must not advertise a browser path until possession of the actual role key is verified. `RoleAccess` currently folds refusals into a generic message. |
| G4 | Role queue metadata, voting history/status, eligibility counts, per-row sentiment and rationale editor are not at design parity. | The role queue API returns action/type/expiry, not the full metadata, current vote or sentiment contract. The role action/rationale route renders a ballot, not the designed editor. |
| G5 | DRep-specific sentiment and note lists, plus pool/network public notes, are not integrated in action review. | Existing `SentimentNotes` still has no production caller. The available action sentiment endpoint returns network/pool aggregates, not DRep-private data or paged notes. No private-note content is fabricated or exposed by this change. |
| G6 | Reopening an already built role batch on another device is incomplete. | The current batch ID is kept in localStorage. The role list response exposes transactions but no batch IDs; add an authorized batch-discovery contract before claiming cross-device signing recovery. Unbuilt choices now do persist cross-device through R1. |
| G7 | Role on-chain block numbers, block-card motion and independent retry/recovery are not the complete spec 25 journey. | Role transaction read returns state but no confirmed block number. `RoleSigning` retains the existing all-verified batch gate. Do not invent block data or alter safe submission semantics just for animation. |
| G8 | Full visual and live-chain acceptance remains unverified. | No 4,362-board raster comparison, real wallet signing, Preview transaction, team key rotation, native assistive-technology run or native-speaker review. Registration, moderation, delegator private-note recovery and matching need their own full journey evidence; component/route presence is not a pass. |

## Validation notes

The checked-in browser test uses intercepted API fixtures and never sends a real
transaction. It checks persistence across navigation/reload, survey changes,
server byte figures, 375/768/1280/1536px light/dark layouts, modal focus return,
page overflow and an axe scan of the ballot dialog. Record final command results
in the MR. An initial run before changes reproduced six backend role failures
and five role UI failures; the baseline frontend suite needed `CATALOG_BASE_REF`
set to this MR's actual target (`origin/dev`).

Manual deployment jobs remain untouched. After review/merge, a human must choose
the Preview build/deployment jobs and exercise real, authorized wallet/role
fixtures. Remote CI is not watched by this task. Time is not logged: this is a fix.

## Reproducing the inventory

Decode Penpot `get-file` with a Transit JSON reader, then decode each string in
`data.pages-index[pageId].objects`' `penpot/objects-map/v2` representation with
a fresh reader handling the `shape`, `point`, `matrix` and `rect` tags. Top-level
boards have parent ID `00000000-0000-0000-0000-000000000000`; omit that root itself.
Record file revision, board ID/name and width/height. Shape counts alone never
prove rendering, prototype behavior or implementation fidelity.
