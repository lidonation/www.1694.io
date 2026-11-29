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
- Review fixes: removed nested draft-status conditionals; hidden bio is preserved verbatim rather than validated as an invisible, unfocusable Edit field. Its Advanced/publication validation remains with #312/#302. The schema still validates every field this page edits.
- Browser review found that the wallet context's legacy `currentLocale` stays `en` on `/de/`. The Edit form, profile layout and proof redirect now use next-intl's active locale directly, and profile initialization recognizes the update route without relying on that stale context value. The legacy Links redirect also runs at layout entry, even while access/profile selection hides route children.

## Verification commands

Run in `frontend/`:

```sh
pnpm format
pnpm lint
pnpm typecheck
pnpm test --maxWorkers=1
pnpm test:profile-edit-browser
```

The browser command builds production assets, starts its own loopback server on a free port and runs only `WalletConnection/editProfile.cy.ts`. It stops that server on completion. The fixture API is intercepted in the browser, never a real session or uploaded picture. `PROFILE_EDIT_REUSE_BUILD=1` is for diagnostics against an unchanged existing build only.

No new environment variables, deployments or manually triggered CI jobs are required for this MR. Preview/production deployment jobs are release-wide and remain untouched. Real-wallet, IPFS, native screen-reader and native-speaker acceptance stays with #318/#317. Penpot pixel parity remains unverified because its API timed out. The production build/browser run used Node 24.22.1. The pinned Node 26.13.1 was subsequently found in the shared tools directory and is used for the final unit, type, lint and formatting checks.

## Review and evidence

OCR v1.13.13 supplied the file list and project rules. Every changed file, including the excluded tests and removed forms, was reviewed. Final source review has no remaining findings. Review fixed overlapping legacy guard capture, silent wallet-target selection, invisible bio validation and active-locale initialization. No OpenTelemetry changes are introduced by this frontend-only work.

Production browser verification: nine passing cases, with form axe checks and light/dark renders at 375, 768 and 1280px, a German legacy URL, Edit/Review/Back and access denied. Pixel parity to the live Penpot source is not claimed.

- Final lint cleanup uses `useWatch`, a memoized/revoked object URL and an unoptimized Next image for the local picture preview. Entry-only callbacks use React's effect events, so they do not depend on unstable context functions. No lint suppression or test timeout change was added.
- Strict Mode preview review: local blob URLs now belong to committed external-store subscriptions rather than render-time memoization. Strict Mode cleanup/setup, changing the picture and final unmount have a focused live-URL/release regression test.

## Final local result

On Node 26.13.1: all 1,614 tests in 182 files passed, with one worker to avoid unrelated shared-machine timeout failures. No test timeout or assertion was weakened. Production build and all nine isolated-API browser cases passed, including six viewport/theme combinations and the German route. Formatting, TypeScript and lint passed; lint retains 148 unrelated legacy warnings.

Remote CI has not been checked; nothing has been merged or deployed. All local fixture servers were stopped by their harness. No feature-specific manual pipeline job is required; release-wide `app-preview` and `production` jobs remain untouched.
