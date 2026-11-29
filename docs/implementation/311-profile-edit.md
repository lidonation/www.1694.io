# #311 — unified Edit profile

Target: `release/2.0.0`. Started 2026-11-29T04:06:07Z.

## Contract and scope

The Edit form uses `ProfileEditInput`: existing details plus a list of label/URI pairs. It saves those values and an optional local image together through #310's store; no upload, signature or publication occurs here. Review remains at `update/step4` (#314), advanced JSON-LD remains #312 and hosting remains #315.

## Requirements

- R1: One responsive Edit page for details and links, optional email/payment under Advanced, Field/RHF/Zod, no wallet payment default.
- R2: Shared API limits, trimmed required name, optional email/network-aware receiving address, safe links and local image validation; focused linked error summary.
- R3: Save/restore/discard a scoped draft, timestamp, unsaved state and storage failure recovery; Review saves the latest details, links and picture first.
- R4: Fresh ownership check, sign-in return, own-profile selection, access denied and retryable unavailable metadata without a writable form.
- R5: Two-step progress, active-locale breadcrumbs, old Links redirect/focus, proof only when needed.
- R6: Shared leave protection only for unsaved work, including shell links, Cancel, history and unload. Session/proof cancellation preserves valid saved drafts.
- R7: Regression tests, accessibility checks and responsive light/dark browser checks.

## Sources and decisions

Read #311 and every note, its related issue descriptions, spec 06, AGENTS.md, CLAUDE.md, root/frontend README, CONTRIBUTING, release stack decisions, existing ownership, draft and leave implementations, and CI configuration. No `.claude/docs` or `.spec` instructions exist in this fresh checkout; the tracked UI/UX spec is authoritative. Linked Penpot API timed out; exact pixel parity is unverified.

No exclusions supplied during the question window. Preserve duplicate labels as separate list entries. Preserve bio/extra metadata untouched rather than expose another general-purpose editor. The existing proof component is reused, never a third numbered step. No automatic save on leaving and no new storage outside the profile draft store. The graph found no resolved callers for the affected route components; source search confirms UpdateProfile is mounted at step1, progress at the workflow layout, and legacy submit controls reference STEPS.

## Integration notes

- The redesigned editor uses the shared leave hook directly; layout capture events are disabled on step1 so a second legacy guard cannot become dirty behind the saved form.
- Retired per-field session-storage copies are intentionally ignored. All restored field values and the picture now come from the scoped profile store, as #311 requires. Saved snapshots, not an undocumented keystroke autosave, survive reloads.
- The graph's `detect_changes` rejected this standalone checkout because it is not a worktree of the graph server's checkout. Reviewed the local diff and searched callers instead; no graph clean result is claimed.
- Direct Edit entry without a selected/restored DRep now offers the account's own and claimed profiles instead of silently choosing the wallet DRep. Explicit edit entry points still initialize the selected ID. This required removing only the wallet-ID fallback in `initializeUpdate`.
- New editor, validation and access copy uses `profileEdit` in all six message catalogs. The five non-English catalogs are draft translations; native-speaker/community review remains #317.
- Production browser tests exercise the real route with deterministic session, ownership, policy and published-metadata responses. Fixtures choose their DRep explicitly and clear IndexedDB before each new document. No real wallet, upload or transaction is used.
