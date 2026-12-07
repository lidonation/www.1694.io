# Entities Preview verification (#524)

**Incomplete. Do not enable claiming or linking on the strength of this run.**

On 2026-12-07, GitLab listed Preview deployment **16244** at
`30707b828f1d8a7f4918b7a104a85aadfed4ec14` (09:52 UTC). This is deployment
metadata, not a revision asserted by the served pages. The branch was based on
`a71050b8`: it includes #619 and #523, unlike the recorded Preview revision.
The deployed German/Japanese titles use the earlier wording. The current
workspace catalog is not a valid expectation for an older deployment.

Only signed-out, read-only checks were run against `preview.1694.io` and
`preview-api.1694.io`; no response stubs, sessions, transactions, claim state,
mail, or deployment settings were written. `GET /entities` returned four
entries (AlphaGrowth, Amaru, Cardano Builder DAO and Intersect), not the
required five- and 512-entry datasets. Canonical directory and AlphaGrowth
profile responded 200 in `en`, `de`, `ja`; its Record and dispute responded
200 in English. Its claim route responded 404. This verifies only the sampled
route, not the value of the configuration switch.

```sh
pnpm --dir frontend test:entities-preview
```

Set `CYPRESS_BASE_URL` and `CYPRESS_BACKEND_URL` to check another deployment;
Preview is the default for both.

The Cypress suite is a public smoke check. On Cypress 16.3.0/Electron 150,
**12 of 12 checks passed**: eight directory locale × viewport × theme cases
(no page-level horizontal overflow and no axe `color-contrast` violations
reported in `main`), two signed-out management routes, the sampled claim
route and reviewer access to the sampled page/API. Automated contrast checks
can miss text or backgrounds that require manual inspection; this is not
WCAG 2.2 AA conformance. Local Entities and Review component tests: 242
passed, not counted as Preview evidence.

## Spec 17 §19 — Entities

| #   | Criterion                                                     | Preview status | Evidence or gap                                                                                                                                                                 |
| --- | ------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Link wording, accessible name, method and date                | Not tested     | No live linked fixture reviewed.                                                                                                                                                |
| 2   | Shared return-address counts; no count line for one           | Not tested     | Need return-address fixtures.                                                                                                                                                   |
| 3   | Proof without claim; another entity’s action waits for review | Not tested     | Need two managed fixtures and reviewer.                                                                                                                                         |
| 4   | Wallet displays full challenge                                | Not tested     | No real wallet opened the challenge.                                                                                                                                            |
| 5   | Proof refusal, challenge binding and replay protection        | Not tested     | No proof was submitted.                                                                                                                                                         |
| 6   | Key and offline paths never offer a transaction               | Not tested     | No signed-in link dialogs exercised.                                                                                                                                            |
| 7   | Cost, native-script transaction, refusal cases, and Plutus    | Not tested     | No Preview transaction hashes; need a native-script fixture, chain depth and a Plutus fixture.                                                                                  |
| 8   | Withdrawal, review revocation, Record and older link          | Not tested     | Need manager and reviewer with a linked fixture.                                                                                                                                |
| 9   | Entity figure is credited to the entity                       | Not tested     | Need saved figure fixtures with and without a linked wallet.                                                                                                                    |
| 10  | Four claim outcomes and private claim details                 | Not tested     | Sample claim route returned 404; no signed-in claim states.                                                                                                                     |
| 11  | Profile states readable without colour                        | Not tested     | Need all four profile fixtures and colour-off inspection.                                                                                                                       |
| 12  | Management forms absent when not authorized                   | Not tested     | Signed-out AlphaGrowth `/edit` and `/wallets` showed only the two public sections and no form. Loading, failed check, other account and manager states not verified on Preview. |
| 13  | Stub, zero and not-attributable distinct without colour       | Not tested     | Need representative profile, summary and group fixtures.                                                                                                                        |
| 14  | Group/entity pairing and distinct content                     | Not tested     | Public pages reachable; reciprocal links and content division not audited.                                                                                                      |
| 15  | Moderated and immediate detail edits with Record              | Not tested     | No manager edit or review decision saved.                                                                                                                                       |
| 16  | 5/512 entries at 375/1280, both themes, German/Japanese       | Not tested     | Preview had four entries; public layout run below is only a smoke check.                                                                                                        |
| 17  | Name, logo and ADA Handle are not proof                       | Not tested     | No live claim or proof submission.                                                                                                                                              |

## Spec 18 §13 — Review

| #   | Criterion                                                   | Preview status | Evidence or gap                                                                                                                                 |
| --- | ----------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Review access and account-menu count                        | Not tested     | Signed-out `/review` rendered not-found (HTTP 200 per decision 16); counts API answered 404. Other routes, accounts and menu count not audited. |
| 2   | Queue states at both widths and themes                      | Not tested     | Need approved reviewer and queue fixtures.                                                                                                      |
| 3   | Required reason alert, field and server validation          | Not tested     | No reviewer write.                                                                                                                              |
| 4   | Atomic decision, Record, exact mail and failure persistence | Not tested     | No reviewer decision or Mailtrap verification.                                                                                                  |
| 5   | Unconfirmed email prevents decision                         | Not tested     | Need an unconfirmed claim fixture and reviewer.                                                                                                 |
| 6   | Second claim, manager notice, stop/remove permissions       | Not tested     | Need two accounts and an allow-listed reviewer.                                                                                                 |
| 7   | Merge redirect, data movement and joined Record             | Not tested     | No disposable duplicate pair merged.                                                                                                            |
| 8   | Person appears in review log, not public Record             | Not tested     | No review decision read back.                                                                                                                   |
| 9   | Untie survives re-import                                    | Not tested     | No reviewer write or controlled re-import.                                                                                                      |
| 10  | Last manager leaves/is removed, links stay                  | Not tested     | Both paths require managed fixtures with links.                                                                                                 |

## Manual sign-off still required

- Use #464 Preview test identities on each browser wallet supported in the
  deployed picker. Record wallet/version, browser, device/firmware, stake-key
  signing yes/no, evidence, and offline outcome if not supported. No software
  or hardware wallet result is recorded for this run.
- Record transaction hashes for native-script linking, confirmation depth,
  refusal outcomes, and the Plutus reviewer handoff on disposable fixtures.
- Compare public and private routes across visitor, signed-in, four claim
  states, manager, second account and allow-listed reviewer. Review #616/#618
  undo, #619 untie, #620 last manager, #622 merge, and #613 Mailtrap wording.
- Run both data sizes and colour-off checks. Use VoiceOver and NVDA for tab
  order, tablist, initial/returned focus and actual announcements on claim
  and each link dialog. No screen-reader pass or dialog keyboard pass here.
- Keep claiming off until #524’s visibility, signed-message and forbidden-case
  gates pass and reviewer undo (removal and revocation) works on Preview.
