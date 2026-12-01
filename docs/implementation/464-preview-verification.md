# Preview wallet verification checkpoint (#464)

Recorded 2026-12-01T16:46:56Z. Source and target: `release/2.0.0`,
`a50227777a6b31453836a8575f53cfb94caac3ff`. Work item:
[464](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/464).

Status: **incomplete**. This checkpoint makes no release-acceptance claim and
changes no application code, schema, CI, or running configuration.

## Restricted evidence

The source work item is confidential. Its detailed observations and fixtures
are kept outside this public repository, in audience-restricted QM Files:

- [Verification report](https://qm.2lovelaces.io/files?file=e82820f355cf48a4954268c5c7f764c2)
- [Original recorder export](https://qm.2lovelaces.io/files?file=efa7e3f99e75486db905f9e932ebabe3)
- [Evidence bundle and checksums](https://qm.2lovelaces.io/files?file=f4e6a9b1b9e84fc594ae526e29e0f8d9)

These links require existing internal access; this change grants none.
Do not copy the restricted contents into public comments or repository files.

## Result

"The recorder" below is the browser evidence recorder from the source work
item's design; its export (schema `1694-337-evidence/1`) is the original
recorder export linked above. "The matrix" is that work item's 64-cell
check-by-network table. Neither lives in this repository.

The recorder includes every matrix cell. All five checks owned by this work
item are explicitly blocked; no acceptance pass is recorded. Other checks
are marked not run with a reason. The environment-identification prerequisite
is also blocked, so the recorder deliberately leaves the served source SHA
unset. A deployment record alone is not an independently verified page SHA.

The report distinguishes successful prerequisite probes from unperformed
wallet journeys. No on-chain transaction was submitted by this run. No
application repair or deployment was attempted.

## Verification and continuation

The recorder was run in Chromium. Its JSON export was checked
against the source matrix for exact cell coverage, explicit reasons, allowed
statuses, and absence of duplicate cells. The evidence bundle includes an
artifact checksum manifest and excludes credentials and signed login material.
The report passed the house checker in dark, light and phone-width renders.

No application package suite or build was run: this diff is documentation
only, not evidence that the full suite is green.

Resume from the restricted report after the prerequisites are met; do not
regenerate wallets or treat this checkpoint as completion. A human may select
and run the normal `app-preview` job when a suitable build is ready. This
checkpoint requires no deployment. `production` and `weblate_screenshots`
are unrelated manual jobs and were not run.
