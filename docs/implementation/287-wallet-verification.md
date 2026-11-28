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

## Status

Verification is in progress. No real Preview, native screen-reader or 200%
browser-zoom acceptance has been performed. Do not treat this file as a passed
acceptance record. Results will be appended with commands and limitations.
