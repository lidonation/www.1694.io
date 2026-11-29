# #314 Review and publish

Started 2026-11-29T08:24:08Z. Target release/2.0.0.

## Locked contract

`profileReview.types.ts`: ReviewDocument, ProfileReviewRow, PreparedProfileReview.
Review is account/DRep/network-scoped, unsigned and side-effect free. Continue hands
an exact document/hash plus its draft identity to the existing hosting interface.
Any draft replacement invalidates that handoff. Local picture upload remains an
explicit hosting action, not review or draft saving.

## Requirements

- R1: arrival sign-in/ownership/network and matching draft checks; session recovery.
- R2: before/after public fields, individual links, advanced values and unchanged names;
  DRep/network, full download and return to editing.
- R3: semantic no-change path with no preparation, upload, transaction or success route.
- R4: public/copyable, hosting/IPFS permanence, transaction fee/no delegation/no vote,
  separate no-fee ownership proof explanations before the sole Continue primary action.
- R5: fresh anchor hash, blocked stale-base conflict with explicit current-version review.
- R6: exact prepared document/hash on Continue; edits invalidate all hosting state.
- R7: responsive token styling, keyboard/axe tests and local full verification.

## Sources

Read #314 and all comments (none non-system), related #240/#310/#311/#312/#315/
#316/#278/#303/#317/#318 and their comments; tracked UI/UX spec 06, ownership spec,
AGENTS/CLAUDE, root and frontend README, contribution guide, stack decisions,
UI SDK installed beta.10 skill/docs, current ownership/draft/editor and CI patterns.
Fresh clone has no .claude/docs constitution/specs or .spec. No adjacent instructions
are available on the isolated computer. Tracked specs apply. Modern Web Guidance
accessibility consulted. GitNexus impact failed: database missing; source caller
search used instead. #312 MR !676 is unmerged at initial inspection; its
sourceDocument envelope contract is preserved without copying its implementation.

## Decisions

No exclusions or naming changes supplied during the five-minute question window.
Use the existing hosting modal after Continue; hosting redesign/signing remain
#315/#316. No new upload/signing capability. Do not create an explicit native issue
link while auto-close safety cannot be established; retain non-closing Refs #314.

## Integration and review fixes

#312/!676 merged during this run; rebased onto release d1d2922d. Review reuses
`profileMetadataDocument` and `profileMetadataIssues`, including sourceDocument,
unknown fields, context and final policy validation. Advanced opens/focuses the
existing `advanced-metadata` section. Unchanged Review saves an unchanged scoped
draft before navigating, so missing-draft entry still redirects safely.

A browser-discovered lifetime defect was fixed: mounting the hosting subscriber
must not re-read and replace an already-loaded draft snapshot. The shared hook
loads only unloaded scopes; actual saves still replace snapshots and immediately
invalidate Review's prepared file and hosting dialog. No persistent prepared file,
signature or hosting check is added to the store.

Reviewed hosting uses the existing hosting content inside the UI SDK Modal, with
Escape, focus containment, named close and return focus. The legacy modal remains
for other callers. For a local picture, only the explicit hosting upload produces
the final image URL/hash; the reviewed envelope and other values are retained,
and hosting does not replace the draft. Upload-only and signing semantics remain
#315/#316. The pre-upload download is explicitly labelled a review copy.

Project source inspection confirms the single-DRep API returns the indexed chain
metadata hash in metadata.hash; missing/malformed data fails closed. This is an
indexed observation, not a claim of instantaneous chain finality.

Penpot get-file timed out at 20 seconds. Exact board parity is unverified. The
impeccable companion is unavailable in the listed skills. Native-speaker copy
approval and real-wallet/IPFS/native-screen-reader acceptance remain #317/#318.
All locales receive explicit English fallback copy, not unreviewed translations.

## Final verification

Node 26.13.1, pnpm 12.21.0. Full frontend suite: 1,736 tests in 195 files,
zero failures. `pnpm format`, `pnpm lint`, `pnpm typecheck` and production
`pnpm build` pass. Lint retains 130 unrelated warnings; changed code has none.
`pnpm test:profile-edit-browser` passes all 26 Edit/Advanced/Review journeys,
including axe, 375/768/1280px in light/dark, unchanged Edit, missing draft,
stale anchor, Advanced return and exact-hosting handoff. The hosting journey
uses native Chromium DevTools Escape events and checks return focus to Continue.

Inline lido-pr review used OCR 1.13.13 project rules and covered all 20 files,
including tests and docs; no remaining source findings. GitNexus impact/change
queries were attempted but its database/tools were unavailable. Source callers
and the scoped snapshot identity regression provide the fallback evidence.

Remote CI not checked. No remote pipeline/job was triggered, retried or watched.
Manual release jobs remain app-preview and production (main only); neither was
run. No feature-specific environment, migration or deployment is required.
Native non-closing association remains unverified; Refs #314 is not claimed as
such an association. No issue auto-close keyword is used.

## Review fixes (lido-pr-fix)

Merged release/2.0.0 (#324 external handoffs); the only conflict was the
profile-limits fixture import in `reviewMetadata.test.tsx`, already on the
fixture. Hosting a reviewed picture now goes through `withProfileImage`, so an
explicit source body context without an `image` term gains the CIP-119 term
instead of publishing an undefined JSON-LD property. Review uses `PATHS` and the
shared `downloadJson` helper, memoizes the hosting handoff, hides the empty
change list when a conflict leaves nothing changed, and no longer stores an
untranslated picture label in the comparison rows.
