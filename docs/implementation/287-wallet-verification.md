# Wallet verification contract (#287)

Started 2026-11-28 05:57:51 UTC. Base and target: `release/2.0.0`.
Baseline: `b759cef9`. This is a verification task, not a new wallet feature.

## Requirements and evidence boundaries

| ID | Required evidence | Scope |
| --- | --- | --- |
| R1 | Eternl on Preview: sign in, connection/signature refusal, wrong network, account switch | Real extension; mocked Cypress is supporting evidence only |
| R2 | Delegate with no delegation, replacing one, unregistered stake key, declined transaction, insufficient funds | Real Preview transactions, deposit and fee comparison |
| R3 | Not confirmed in time → Check again finds late confirmation | Real transaction hash plus deterministic regression |
| R4 | Create/use login file and delegate offline | Reconcile with current CardanoSigner challenge flow; never use a real signing key in fixtures |
| R5 | MeshSDK #401: DRep registration, update, retirement and vote with rationale | Real Preview transactions |
| R6 | All 11 permission rows, visitor / non-owner / owner | Backend enforcement, not only hidden UI controls |
| R7 | 375 / 768 / 1280 px, both themes, 200% browser zoom, keyboard and native screen reader | Automated DOM/focus checks do not replace VoiceOver/NVDA |
| R8 | Session survives reload, logout survives reload, token not readable to page scripts | Real cookie attributes plus supporting backend/session tests |
| R9 | WalletConnection and NewNote Cypress suites current and green | Production local build; distinguish mocked browser API from Preview |
| R10 | Copy matches actual wallet/network/deposit, findings recorded separately | No claim based solely on a mocked wallet |

## Locked contract and slices

No production API/type changes. Use the existing cookie-session shape
`{stakeKey, loginMethod, expiresAt}` and current note POST bodies. Retain the
real Mesh adapter in wallet browser tests. Never submit transactions from tests.

1. Establish baseline and update obsolete NewNote fixtures/selectors. Keep each
   create/update example independent, assert the outgoing payload, successful
   page state, and the unsaved-navigation contract.
2. Fill the intermediate-width CardanoSigner/session-recovery coverage without
   duplicating existing wallet state tests.
3. Record the complete Preview/permission/accessibility matrix and remaining
   blockers, review the whole diff and run local verification.

## Sources and decisions

Read #287 and its comments, parent #238, #271, #275–286, #288, #300, #318,
#337, #355, #366, #390 and #401 and their discussions. The #287 stack comment
adds #401's manual checklist. Consulted root AGENTS.md, CLAUDE.md,
CONTRIBUTING.md and README, frontend README, current wallet/ownership spec,
release stack spec, browser CI spec/runner, wallet implementation notes,
cookie contract, Cypress support/inventory/quarantine and affected forms,
services and controllers. The referenced `.claude` constitution/spec paths are
absent in the fresh release checkout; no `.spec` or additional adjacent guidance
was found in this run's isolated directory.

Target is explicitly release/2.0.0. Five-minute question window elapsed without
access to an Eternl test wallet or a machine with VoiceOver/NVDA. Real checks
remain blocked, not passed by substitution. No signing keys or real transactions
are introduced. Existing source copy is not changed without real-wallet proof.

The quarantine guide requires completing #355 before removing its exclusion.
Therefore update and explicitly execute NewNote while retaining the quarantine;
passing a fixture suite alone is not completion of real Notes acceptance.

GitNexus file impact resolved no callers for the old NewNote spec (UNKNOWN,
not a safety guarantee). Text search finds inventory/quarantine and historical
README references; no production module imports this Cypress spec.

## Result matrix

All rows below are **not a real-wallet acceptance pass**. `Blocked` means no
wallet/machine/access was available; it does not mean the app failed that flow.

| Preview flow | Eternl / offline result | Supporting local evidence |
| --- | --- | --- |
| Sign in | Blocked | Real Mesh adapter with a fixture CIP-30 API, success/refusal paths |
| Decline connection | Blocked | Both themes at 375, 767, 768, 1280; title focus, Tab containment, live region, Escape/return |
| Decline signature | Blocked | Signing state, stake address and decline rendered |
| Wrong network | Blocked | Mainnet refusal before signing; account-change recovery |
| Switch account while signed in | Blocked | Event and focus fallback; logout and recovery on the same route |
| Delegate with no delegation | Blocked | Existing delegation unit/state tests only |
| Replace delegation | Blocked | Existing delegation unit/state tests only |
| Delegate from unregistered stake key | Blocked | No real certificate/deposit comparison |
| Decline delegation transaction | Blocked | Existing mocked transaction outcome tests only |
| Underfunded wallet | Blocked | No real wallet balance/fee check |
| Timeout and Check again after late confirmation | Blocked | Existing mocked polling tests only; no Preview hash |
| Create/use login file and delegate offline | Blocked / historical requirement mismatch | Current release uses a CardanoSigner challenge, not reusable login-file upload. Browser test covers challenge/copy/rejection/session restore, not offline signing |
| Register/update/retire DRep and vote with rationale (#401) | Blocked | Existing Mesh fixture/unit tests; nothing submitted |
| Cookie reload/logout and script unreadability | Blocked on Preview | Mocked session restoration/logout and backend cookie tests; fixture browser tests cannot prove HttpOnly |
| Connect/sign copy and transaction deposit | Blocked | No wording changed on the strength of mock wallet output |
| Native VoiceOver/NVDA and 200% browser zoom | Blocked | Automated DOM/focus and axe are not substitutes |

Preview `/en` returned HTTP 200 on 28 November. This establishes reachability,
not the deployed revision or wallet acceptance. The attempted root API health
path returned 404; that alone is not evidence of API downtime.

## Permission audit

The three-role live matrix remains unexecuted. The intended table in spec 04
section 8 stays normative; insecure current behavior must not become the spec.
Source/isolated controller observations below are not a live data-access test.

| Permission row | Visitor / non-owner / owner expectation | Observation and owner |
| --- | --- | --- |
| Browse profiles, timelines and votes | Yes / Yes / Yes | Public routes; live three-role audit pending (#318/#337) |
| Everyone notes | Yes / Yes / Yes | Public reader; visibility enforcement acceptance pending #338/#355 |
| Delegators-only notes | No / only delegator / Yes | Single-note controller/service has no reader argument; pending #338 |
| Delegate | Sign in / transaction / transaction | Wallet fixtures only; real signing pending |
| Own voter page | Sign in / Yes / Yes | Wallet menu tests support navigation, not live identity isolation |
| Notifications | Sign in / Yes / Yes, own only | Session guard exists, recipient/resource ownership is not bound to that session; isolated reproduction below |
| Reactions/comments | Sign in / Yes / Yes, as self on readable notes | Comments have no guard; reactions accept body voter. Existing #342 owns the gap |
| GovTool comments/polls | Sign in / username / username | GovTool server session work and live acceptance pending (#360/#390) |
| Claim profile | Sign in / No / Yes | Ownership UI is not backend proof; #318/#405 acceptance pending |
| Edit profile | No / No / transaction | Live authorization/signing pending #318 |
| Write/edit/delete note | No / No / Yes | Mutation guard does not bind body identity/profile; delete endpoint absent here. Existing #340/#341 own these gaps |

### Local permission diagnostic

Boot the actual compiled `CommentsController` and `NotificationsController` in
`Test.createTestingModule`, with `configureSessionSecurity`, the actual
`JwtStrategy`/`JwtAuthGuard`, a local-only signing secret and an in-memory
signature lookup that recognizes fixture account A as ID 1. Replace only data
services/repositories; use supertest, an allowed loopback Origin and an A-only
session cookie. Never send this diagnostic to Preview or use real IDs/tokens.

Observed: anonymous POST `/comments/7/note/add` with body voter B returns 201
and invokes insertComment; anonymous GET `/notifications/2/all` returns 401;
the same GET with A's valid cookie returns 200 and invokes getNotifications(2).
POST `/notifications/2/read` with A's cookie reaches markNotificationAsRead(2),
without any owner lookup in the controller. The real notification service also
looks up only the supplied notification ID. This proves missing controller
identity binding; mocked storage is not proof that a live private record was
read or changed. Rerun the diagnostic as described above to reproduce it; no
output is stored outside this record.

Notes visibility, note mutation ownership and reaction/comment identity already
have open tickets #338, #340 and #342. No duplicate was filed.

### Notification isolation defect

Not yet filed; filing needs separate approval under the ticket-writing
workflow. No issue comments, labels, assignee or status were changed.

- **Defect:** `NotificationsController`
  (`backend/src/notifications/notifications.controller.ts`) is guarded by
  `JwtAuthGuard` but takes every recipient and notification ID from the URL
  path. Any signed-in session can list another recipient's notifications
  (`GET /notifications/:recipientId/all`), create one for them
  (`POST /notifications/:recipientId/new`) and mark any notification read or
  unread (`POST /notifications/:notificationId/read` and `/unread`); the
  service looks up only the supplied ID.
- **Expected:** these routes resolve the recipient from the session and reject, or
  return nothing for, records that voter does not own.
- **Evidence:** the local diagnostic above; no live record was read or changed.

## Verification

Node 26.13.1, pnpm 12.21.0, Cypress 16.3.0, Electron (not Chrome).
A production Preview-network build compiled successfully. Focused wallet specs:
28 passing; updated NewNote: 12 passing. The legacy NewNote baseline was 0/2,
including a live backend request and an undefined cross-test note ID.
The transient snackbar was not used as save proof; the retained contract checks
outgoing payload, saved form state, route handoff and cleared dirty navigation.

Frontend: 1,236 tests in 143 files pass with four Vitest workers. Backend: 599
pass, 11 existing opt-in SQL tests skipped; queue: 114 pass. Backend and queue
use two workers each, never more than five concurrent test workers including
Cypress. All three builds/type checks/format checks pass; lint exits zero with
existing warnings (frontend 167). No test retries, disabled tests or weakened
rules were added.

Whole-app backend e2e is not green: missing ACTIVITY_TEST_DATABASE_URL,
app-bootstrap hook timeout and existing empty drep-claim suite. Queue e2e cannot
start without web_db/Redis. No shared service/database was changed. These are
recorded verification blockers, not claimed passing integration coverage.

Full production Electron result: 391/403 pass, 12 fail in four unchanged specs:
AboutDReps/aboutDreps.cy.ts (2), Accessibility/interaction.cy.ts (6),
Header/header.cy.ts (3), Shell/systemPages.cy.ts (1). All WalletConnection,
NewNote and unsavedChanges examples pass in that same run. The full suite is
not green; no failed assertion was changed or quarantined for this task.

Chrome for Testing 159.0.8154.6 confirmation completed six specs: AboutDReps
66/66, interaction 6/6, header 22/23, system pages 11/11, NewNote 12/12 and
CardanoSigner 6/6. The header language selector still matches two elements at
header.cy.ts:133. The command exceeded its foreground deadline and stopped
progressing during sessionEnded; only the six completed spec results count,
not a complete Chrome run. Remaining wallet checks are proven by the complete
Electron run, not claimed as completed Chrome checks. Owned Chrome processes
were stopped. Electron-only failures are not asserted as product defects.

The checked-in NewNote quarantine is unchanged: #355 completion is still
required. Run the full local suite including that file with an explicit local
`excludeSpecPattern: []` override. Unstubbed browser API requests still fail.
Cypress runs are serialized and use separate evidence folders; a first baseline
was interrupted when a simultaneous exploratory run cleared its video output.
That failed baseline is not a passing run and is not billable work.

Reproduction, after a production build configured with the same loopback API
and a running local fixture server (the CI runner supplies its archive fixture):

```sh
# Standard active suite, including production build and fixture/server lifecycle:
CYPRESS_BASE_URL=http://127.0.0.1:3287 \
CYPRESS_BACKEND_URL=http://127.0.0.1:8287 \
CYPRESS_BROWSER=electron node ci/run-browser-tests.mjs

# Explicit local-only Notes restoration, while the server is running:
cd frontend
CYPRESS_BASE_URL=http://127.0.0.1:3287 \
CYPRESS_BACKEND_URL=http://127.0.0.1:8287 \
pnpm exec cypress run --browser electron \
  --spec 'cypress/e2e/NewNote/newNote.cy.ts,cypress/e2e/WalletConnection/*.cy.ts' \
  --config '{"excludeSpecPattern":[],"retries":0,"video":false}'
```

The CI runner owns its server and stops it when it exits: do not launch a second
Cypress process against that server while it is running its own suite.
For focused reruns start a separately owned production server/fixture first.

## Review and delivery

The inline lido-pr pass reviews every changed file, including documentation,
using OCR delegation rules (v1.13.13). No production symbols were modified.
Fixture helpers have one test-file caller each (LOW); pre-commit graph change
analysis reports LOW and no affected production process. Review of scope,
assertion value, security, duplication, performance and source claims found no
remaining change-level finding. Existing permission gaps are acceptance blockers,
not regressions introduced by the test diff.

The final diff has six reviewed files. GitLab documentation confirms a plain
issue reference links an MR without closing it; the instance has the default
closing pattern and project auto-close remains enabled. Only `Refs #287` is
used; native related-MR and empty closing-issue read-back are required. No
project setting is changed.

MR remains Draft until real acceptance and recorded integration blockers are
resolved. Remote CI is not checked or manually triggered. Manual jobs are
`app-preview` (when an authorized operator chooses to deploy with DEPLOY_WEBSITE)
and `production` (main branch rollout only); neither was run. No merge, deploy,
wallet signature or transaction submission took place.

Time not logged: this run corrects existing tests and records verification;
it does not add a new feature. No extra review entry is created by the inline
review. Development/review/go-live billed: 0m/0m/0m.
