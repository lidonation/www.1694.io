# Phase 8 Preview verification checkpoint

**Not release sign-off.** The browser changes are regression tests and read-only
diagnostics; no running configuration, deployment or application code changes.
The approved matrix, original recorder and detailed evidence belong in the
verification workspace, not the public repository.

## What to run

| Requirement | Check | Command or spec |
| --- | --- | --- |
| R1 | Public Timeline → linked second-page vote → GovTool; rationale expanded and card focused | `frontend/cypress/e2e/Phase8/handoffs.cy.ts` |
| R2 | Rendered host isolation, narrowly labelled Learn exception, and wrong-network regression in both directions | Same spec; `frontend/cypress/preview/phase8-links.cy.ts` for an explicit live run |
| R3 | Saved Governance action view while the internal page is unavailable, fallback links, reset/undo, storage refusal and the signed-out entry | `frontend/cypress/e2e/Phase8/handoffs.cy.ts` and `frontend/cypress/e2e/Preferences/preferences.cy.ts` |
| R4 | Generate one status per matrix cell without accepting missing, stale or misattributed evidence | `python3 ci/tests/phase8-release-notes.test.py` |
| R5 | Check that retired components no longer exist | Static source/import search and GitNexus context for the eight retired components; no application cleanup was necessary |

Run the two fixture specs through the existing production browser runner, one
at a time, from the repository root after the frozen frontend install:

```sh
CYPRESS_SPEC=Phase8/handoffs.cy.ts node ci/run-browser-tests.mjs
CYPRESS_SPEC=Preferences/preferences.cy.ts node ci/run-browser-tests.mjs
```

The default browser job also discovers these specs. The loopback fixture places a
public Timeline reference on the second Votes page. The crawler checks the
rendered English home, directory, CIP reader, Timeline and Votes pages; it is
not a recursive audit of every public record, locale or interactive state. It
checks links without requesting their external destinations. The editorial
exception is limited to labelled mainnet GovTool action sources under the CIP
reader's Ongoing workstreams section. Mainnet is not exempt from Preview links.

For a read-only live diagnostic on the documented site, select a public DRep
with a populated record on the network. Run from `frontend/`:

```sh
PHASE8_NETWORK=preview PHASE8_DREP="$PUBLIC_DREP_ID" pnpm exec cypress run \
  --browser chrome --config-file cypress.phase8.config.ts
```

Select `mainnet` only for a release-2.0 mainnet verification. A successful
crawl does not identify the build or attest a wallet journey. For live
acceptance first record the deployment job and commit, independently verify
the source commit served by the page, and retain the response hash and UTC time.
Do not interrupt a shared service to create a test failure; server-rendering
fault scenarios need a local production build and disposable upstream fixture.

## Release notes and outstanding checks

Export the original recorder for each owner, keeping its full cell list. From
the repository root, in an evidence workspace restricted to the intended
reviewers, generate the status report beside the exports:

```sh
python3 ci/phase8-release-notes.py "$MATRIX" --run-337 "$PREVIEW_EXPORT" \
  --run-464 "$WALLET_EXPORT" --run-465 "$ACCESSIBILITY_EXPORT" \
  --run-466 "$RECONCILIATION_EXPORT" > phase8-verification-status.md
```

Omit the argument for a missing export. Only the owner of each cell can supply
its status. A Preview pass requires an evidence entry, a matching full source
SHA and a recorded Preview identity pass. Missing exports stay not run;
reported passes on a different or unattested build stay blocked. Reasons and raw
observations stay in the original recorder, not in the public status summary.
Mainnet is deferred to its own release verification. No Preview result implies
mainnet acceptance.

| Open check | Decision or remaining work |
| --- | --- |
| Second action link | AdaStat, after GovTool while the internal action page is unavailable. The fixture regression checks the order. |
| Signed-out entry | Wallet dropdown, or mobile menu; no footer link. Covered by the local Preferences spec. |
| Language preference | No cookie. Explicit path wins, then stored preference, supported browser language, then English. Live privacy and all six locale checks are still open. |
| Defaults and theme | Cardanoscan, 1694.io, system theme, browser language/English, full ADA, date, UTC. Device-local storage; header and dialog share the setting. Live first-paint and cross-browser/origin checks are still open. |
| Governance action view | Always visible; the fallback explanation remains while the page is unavailable. Local switch-off coverage exists; switch-on on the actual page was not run. |
| Explorer URL patterns | Still open: a rendered host check is not proof that each explorer destination resolves. |
| Tally and Impact boundary rules | Governance review still open, including attribution at ratification, expiry/drop and automatic-option cases. |
| Replacing a published rationale | Still open; the current design does not offer replacement. |

The inspected GitLab Preview deployment reported a release SHA, but the public
HTML and headers did not attest a commit. Five rendered Preview diagnostic pages
passed the bounded crawl; **no deployed matrix cell is signed off** on that basis.
The wallet checkpoint is incomplete, the accessibility checkpoint contains
failures and unrun assistive-technology checks, and the reconciliation checkpoint
contains failures and blocked data comparisons. Full Preview states, real-wallet
evidence, real screen-reader evidence and independent build identity remain
necessary before release acceptance. No mainnet check or manual deployment job
was run. Remote MR CI has not been checked.
