# #334 — owner vote rationale contract

Target `release/2.0.0`; started 2026-12-01T08:20:29Z.

## Requirements and slices

- R1: owner band; strict owner/open/explicit-null eligibility; unknown fails closed.
- R2: Write and safe Markdown Review, unchanged synced choice, fee/network and
  public/permanent warning. No note reuse or first-vote route.
- R3: exact proposal transaction hash and nonzero-capable index; signed-in DRep;
  fresh ownership/action checks on open, before signing and before submit.
- R4: shared metadata hosting, exact CIP-100 bytes and BLAKE2b-256; no separate
  server rationale record. Re-edit invalidates preparation and hosting checks.
- R5: shared transaction signing (including login-file offline signing), declined
  returns to Review unchanged; submitted/timeout distinct from confirmed Published.
- R6: retain uncertain transaction identity and never offer blind resubmission;
  Published suppresses the entry in the session until synced chain anchor arrives.
- R7: session recovery keeps text/address; account change cancels; closed action
  blocks signing; dirty dismissal asks to discard; modal focus/short-mobile layout.
- R8: all six catalogs get glossary-consistent AI drafts; native Weblate review
  and Preview wallet/read-back acceptance remain #336/#337/#464.

Slices: contract and eligibility; shared hosting/dialog and transaction integration;
translations and browser fixtures; full local verification and inline review.

Contracts: `RationaleChoice`, `RationaleBlock`, `RationaleReceipt` in
`voteRationale.ts`. Receipt scope is account/network/DRep/action hash/index, never
card position or a vote transaction. Receipt stores no text; it is a device-local
send checkpoint, not a source for the Votes rationale. Confirm only on strict true
from the shared transaction-exists service. Timeout is not rejection.

## Sources and decisions

Read current #334 body and all notes, linked prerequisite MR states, approved HTML
handoff and prototype, shared Modal/hosting/signing/ownership/votes code, root and
frontend guides, specs 07/331/459 and the release stack decisions. Prerequisite
implementation MRs are merged, despite stale issue labels. Current checkout has no
`.spec` or `.claude/docs` constitution/template referenced by CLAUDE; the current
ticket and approved handoff supply this spec. Use existing design tokens and Source
Serif 4 for rationale dialog titles. No Penpot parity claim, no production changes.
GitNexus query returned unrelated metadata; impact could not resolve the newer
ProfileHostingView or VotesComposition; Modal resolved the legacy symbol instead.
These are UNKNOWN, not safety evidence; inspect the local diff and callers.

Receipt contract amendment: persist the original submitted choice with the body
hash. Use localStorage (no text, signatures or tokens) under a normalized DRep
scope so tabs share the send checkpoint; use the existing browser signing lock.
Published retains a status control but never offers Add rationale again. The
receipt is not rendered as a synced rationale. Session expiry retains the mounted
account scope; account switching discards that in-memory draft.

## Verification and operational boundaries

- Frontend only; no backend schema, chain indexer or server rationale record added.
- `pnpm test --maxWorkers=6`, format, lint and typecheck run with Node 26.13.1.
- Production build uses isolated fixture API and Preview settings.
- `pnpm test:rationale-browser` reuses the established production Votes harness;
  the fixture exposes one owned, open vote with an explicit null rationale.
  No wallet or real chain is called. It checks long text at 320/390/1280 by 640,
  both themes, actual Source Serif, pinned footer, exact CIP-100 download/hash,
  dirty-dismissal retention and axe checks. Review body gained a keyboard tab stop
  after the browser scan detected an inaccessible scroll region.
- Legacy timeline Add rationale navigates to the canonical Votes tab. It no longer
  supplies legacy card fields to a signer; the old single-field/toast modal is
  removed. The active Votes entry owns eligibility and all signing guards.
- Shared hosting copy is reused for preparing, checking, mismatch/unreachable,
  session and upload failures. Rationale-specific review/result and transaction
  transition wording was written from the approved flow, without new Penpot boards.
- All six message catalogs have glossary-checked drafts; native review is #336.
- Preview wallet submission, anchor read-back on GovTool/after sync, screen reader
  and release acceptance remain #337/#464, not claimed by simulated checks.
- Remote CI is not checked. `app-preview` and `production` are manual deployment
  jobs; no remote job is triggered, retried, approved, merged or deployed here.

Final verification uses Node 26.13.1 and pnpm 12.21.0. Frontend 2,293 tests,
backend 1,019 and queue 223 pass. Backend and queue SQL suites use two separate
throwaway PostgreSQL 17 databases, with three workers each (six total); frontend
uses six workers separately. Package format checks, lint, type checks and builds
pass. Existing frontend lint warnings remain (95); none comes from this change.
No test is skipped or weakened by this MR. The temporary databases are stopped
and removed at closeout. Real wallet/screen-reader acceptance is still separate.

Final review also pins the signing session generation: expiry and same-account
reconnection cannot continue an old signing attempt. Shared session-ended events
return an unsigned flow through Review with its text and hosting address kept.

Rendered review checks the final 320px dark and 1280px light Review states. The
shared rationale variant resets its scroll body to the top when its stage title
changes, so the reviewed vote starts in view after writing long text. Browser
assertions cover the reset, retained source and the visible pinned footer.

Release integration: merged `a0770668` without rewriting pushed history. Preserve
#457 automatic Yes/No exclusions in the legacy navigation shim and #402 removal
of MUI Lab. Pin the pre-existing direct Votes-page test clock after its dated seed
crossed the 24-hour stale threshold; keep its exact assertion unchanged. Final
package run uses three frontend, two backend and one queue worker (six total),
with separate temporary PostgreSQL databases. All 3,535 tests pass.
