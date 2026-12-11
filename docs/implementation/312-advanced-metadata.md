# #312 Advanced metadata

Started 2026-11-29T06:43:32Z. Target release/2.0.0, base 269c918c.

## Contract and requirements

- R1: A single shallow overlay changes only explicitly edited body properties; untouched JSON values, object-valued literals, nested extensions, image/reference extras survive Edit, draft, Review and export.
- R2: Closed-by-default Advanced exposes optional public email/payment, existing bio and arbitrary existing fields, editable without leaving Edit.
- R3: Explicit JSON-LD mode uses a labelled raw textarea, reports parse line and schema field, synchronizes with form on Apply; invalid raw content never reaches Review.
- R4: Both modes save only through the scoped local draft store; no wallet/upload on edit/save. Dirty navigation and recovery remain protected.
- R5: Shared server policy applies to all standard fields and the serialized whole file in UTF-8; validation cannot silently truncate/drop fields.
- R6: Token/ui-sdk UI, responsive light/dark, keyboard/error focus and compatibility warning. No GovTool interoperability claim.

The source document envelope/context accompanies the draft separately from the body; signed envelope authors are replaced with empty authors with an explicit notice, never reused as a signature on edited data. Signing-named properties which the existing draft sanitizer cannot retain are reported by path and block save, not silently removed.

## Sources and decisions

Read root AGENTS, CLAUDE, CONTRIBUTING, README; frontend README; specs 07 and UI/UX 03/06; #312 and linked #311/#310/#302/#318/#240; implementation #310/#311 and current form, draft, Review and publish callers. `.claude/docs` referenced by CLAUDE does not exist; current docs/specs is authoritative. No adjacent project-specific instructions were present in the isolated workspace. No existing #312 branch/MR found. No change to the prior run's checkout.

GitNexus remote index has pre-#311 symbols; impact reports unknown for JSX callers/new helpers, medium for metadataProcessor file (7 direct importers). Exact local imports and diff must supplement it; unknown is not safe-by-default.

Penpot API read timed out twice. Implement against repository tokens and explicit screen requirements; live design rendering/pixel parity remains unverified. Interoperability against external readers remains #318. No backend, chain signing, upload, hosting or workflow redesign in scope.

## Slices

1. Lossless overlay/document + validation contracts and tests.
2. Advanced and raw editor, draft integration and interaction tests.
3. Review/publish integration, complete local checks, final adversarial diff review, MR.

## Verification and review

- Frontend: `pnpm format`, `pnpm lint` (0 errors, 137 unrelated legacy warnings), `pnpm typecheck` (application and Cypress), `pnpm test --maxWorkers=6`: 1,683 tests in 191 files pass, no unhandled errors. Node 26.13.1 / pnpm 12.21.0.
- Backend: 767 tests pass, 34 existing environment-gated skips; production TypeScript check passes. Queue: 125 tests pass, 3 existing environment-gated skips; build passes. These packages are unchanged. No integration test was newly skipped or weakened.
- Production `pnpm test:profile-edit-browser`: builds the real app and uses an isolated intercepted API. Fifteen cases cover existing Edit/Review/Back/denied/locale flows plus six Advanced/raw round trips (375/768/1280, light/dark), whole-main axe, parse-error focus, reload recovery, and no horizontal overflow. Final code rerun is the delivery gate; screenshots are in the delivered evidence, not committed binaries.
- Retained tests cover exact no-op nested and wrapped JSON, one-name changes, reference-kind counts and removal provenance, UTF-8 byte boundaries independently of editor indentation, 24 deterministic nested-data variants, signing-field paths, raw/form synchronization, explicit raw-image precedence, no edit-time upload/wallet call, and stale/invalid Review refusal. No test timeout, assertion or lint rule was weakened.
- Final single-person adversarial review uses OCR 1.13.13 file selection and repository rules. All application, catalog, test and documentation files are reviewed, including OCR-excluded tests; no generated/vendor files are in the diff. Final open code findings: zero after error-recovery/focus, branching-style and data-provenance corrections.
- Fresh local GitNexus 1.6.12 index supplements the older remote index. Staged change detection reports 101 symbols / 24 affected processes, aggregate critical risk; the shared raw editor is high impact. Relevant merge/build/draft helper callers are low risk individually; JSX-only routes remain unknown. Exact caller/diff inspection and tests cover these paths. FTS could not load, and graph flow enumeration is budget-truncated, so it is not a proof of complete reachability.
- Breadcrumb contrast correction is token-only and shared with notes/proposal workflows; no routing or breadcrumb interaction changes.
- No frontend telemetry instrumentation is present. No instrumentation was added.

## Traceability

| Requirement | Retained verification | Implementation |
| --- | --- | --- |
| R1 | profileMetadataMerge, saveDraft, publishDraft tests | cee4b275 |
| R2 | saveDraft, editProfile unit/browser tests | cee4b275 |
| R3 | profileMetadataMerge, metadataEditorDraft, saveDraft tests; six browser raw journeys | cee4b275, 1b546dee |
| R4 | existing scoped draft suite, saveDraft, metadataEditorDraft, publishDraft | cee4b275, 1b546dee |
| R5 | profileMetadataMerge, profileEditSchema, reviewMetadata tests | cee4b275 |
| R6 | editProfile.cy.ts whole-main axe and viewport/theme checks, agent-readable controls; six catalogs | cee4b275 |

Remote CI: not checked and not manually triggered. No feature-specific manual pipeline job; release-wide `app-preview` and `production` remain human-controlled and untouched. No merge, deployment, signing or chain transaction performed. Review's full presentation/conflict/no-change redesign remains #314; native-language approval remains #317; live-wallet, external-reader interoperability and human assistive-technology acceptance remain #318. Penpot render/pixel parity remains unverified because the source API timed out. No new environment variables or operational steps.

## Review fixes (lido-pr-fix, 2026-11-29)

- Merged `release/2.0.0` (#307): the inline card editor is gone, so the card and its test follow #307; catalogs and CHANGELOG keep both features.
- Review applies the draft-only document checks (signing material, current limits) only to a draft. An unchanged, signed published profile no longer blocks Review; an invalid draft resets Review progress to pending.
- Links added in the form are `@type: Other` references and uploaded pictures are `ImageObject`s, as the previous publisher wrote them.
- A kept source context gains a `CIP119:<field>` term for each body field it does not define; existing terms and `@vocab` contexts are untouched.
