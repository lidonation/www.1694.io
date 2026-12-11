# 315 Profile hosting

Started 2026-11-29T10:09:32Z. Target release/2.0.0, per ticket.

## Locked contract

A prepared file owns one UTF-8 JSON-LD string and its BLAKE2b-256 hash. The download and metadata upload use that string unchanged. Self-host approval belongs to the exact URL and file; only `valid === true` with no error status counts. Image upload precedes preparation under both choices. An in-flight lock prevents duplicate work; completed uploads survive retries. No chain action happens during hosting.

The signing handoff carries text, hash, URL, network and DRep. Signing/submission state redesign belongs to #316; the existing shared transaction flow remains the adapter.

## Requirements

| ID | Contract |
| --- | --- |
| R1 | Dedicated profile hosting page; vote rationale modal preserved |
| R2 | Explicit IPFS disclosure; uploading, ready, failure/retry, no publication claim |
| R3 | Image notice before either choice; image address/hash in prepared file; image failure blocks preparation |
| R4 | Self-host download, authenticated Check, four distinct outcomes, fail closed |
| R5 | Match invalidated by URL, file, owner, DRep or network change; stale responses ignored |
| R6 | Serialize once; hash/download/upload identical bytes |
| R7 | Duplicate actions locked; retries reuse completed image/file |
| R8 | Session recovery preserves address; 401 is not unreachable |
| R9 | Signing handoff shows identity, network, destination/hash and no-transaction statement |

## Sources and precedence

Ticket #315 and all comments; related #240/#301/#302/#310/#314/#316/#317/#318/#334 and session #278; current repository AGENTS.md/CLAUDE.md, CONTRIBUTING.md, frontend README, CI, spec 06 and release stack spec 07. Ticket target overrides CONTRIBUTING's older dev target. `.claude/docs/project-constitution.md` and `.claude/docs/specs` are absent from the fresh checkout; tracked docs/specs applies. No external/parent project guidance exists in the isolated checkout.

Penpot file 567e025f-9099-812e-8008-f346ae1e37b3, page db24d758-99a3-5fdc-b6ad-82a139451c84: read desktop/mobile choose, upload, self-host, new-picture self-host boards through scoped get-page API. Choose boards are signing dialogs, not hosting; the Review hosting boards and spec table govern hosting. Reuse existing token styles, Button and UI SDK inputs/radios. No design mutation.

#314 is still open in !678 at discovery. Keep its modal entry compatible; do not merge another feature's changes into this branch. Translation/community acceptance belongs #317; real wallet, Preview and human AT acceptance belongs #318.

## Integration and review

Before first push, refreshed target and rebased onto f278a066 (merged #314). Resolved catalogs by retaining all target Review translations and adding the hosting namespace. The profile-only modal compatibility entry now navigates to the hosting page; vote rationale behavior remains in the legacy modal. Reused `reviewDocument` from #314 for source/envelope fidelity. Updated the old browser expectation from a hosting modal to the dedicated hosting page, and kept its imported limits in the frontend test fixture so isolated frontend image builds do not import backend sources.

Adversarial review fixes: hosting remains progress step 2; an unexpected status value cannot count as a match; a stale URL/file cannot reach signing; the confirmation dialog closes before shared signing opens; identity is checked after asynchronous work; nested conditional logic was simplified to match project OCR rules. Added real page-level envelope/image/draft-identity and login-file signing-adapter regression tests, retaining the behavior formerly tested against the profile modal.

The GitNexus MCP index is not this isolated credential checkout: upstream modal/progress queries returned no callers (unknown), and `requiresSession` was not indexed. `detect_changes` could not resolve the target branch in its indexed checkout. Do not treat these as a clean graph result. Actual diff and caller searches were used; profile entry callers are Review, and legacy vote rationale hosting remains isolated. `saveMetadataToIPFS` upstream impact was low, through service save and controller save only.

## Verification boundaries

Raw byte mismatch is proven locally against the #301 validator and the prepared-text transport. Preview responded HTTP 200 on 29 November, but no authorized real-wallet session was available for the requested hosted-file mutation/takedown experiment. This live acceptance remains #318, not a claimed pass. Native-language review remains #317; all six catalogs carry the complete English fallback namespace. Signing/submission and chain-confirmation state redesign stays #316; the existing shared transaction adapter is reused, with no new signing implementation or deployment.

Browser verification uses isolated API fixtures, the production build, 375/768/1280 widths in light/dark, and axe on the hosting content. Inspectable screenshots show legible controls, focus rings, long-address/hash reflow and no horizontal overflow. These are limited visual/automated checks, not proof of complete Penpot parity or human screen-reader acceptance. The initial browser evidence ZIP records the review checkpoint before the progress-highlight correction; final renders in the handoff show the corrected result.

## Final local checks

- Frontend: `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test --maxWorkers=6`: 1,827 tests, 202 files. Production `pnpm build` passes.
- Backend: lint, types, build and `pnpm test --maxWorkers=2`: 770 pass, 34 existing environment-dependent skips. No new skip/disable was added.
- Queue: lint, types, build and `pnpm test --maxWorkers=6`: 125 pass, 3 existing skips. No queue code changed.
- Browser: production-build runner, 9 hosting cases and 26 existing Edit/Advanced/Review cases pass. Automated axe and 375/768/1280 light/dark reflow pass. Shared signing dialog focus returns after Escape; hosting-to-Review navigation preserves the draft.
- Formatting/type/lint are green with 0 errors; unrelated baseline lint warnings remain. Focused touched frontend source is warning-free.
- Local checks run with at most eight concurrent test workers (frontend six, backend two); queue six ran separately.
- Full-diff adversarial review used OCR 1.13.13 rules and inspected excluded tests as well. No remaining code findings. GitNexus's disconnected-checkout limitation remains disclosed, not counted as a pass.
- Remote CI is not checked. No remote CI/manual job/deployment was triggered manually.

## Manual handoff

After the human merge/release decision, the existing conditional `app-preview` job deploys Preview when `DEPLOY_WEBSITE=true`; `production` is manual on main under that flag, not this release branch. Both remain untouched. Deploy the backend and frontend together: the new frontend sends validated `metadataText`, and the backend remains backward-compatible with object-based vote rationale callers. No new environment variable, secret or migration.

Before release acceptance, #318 must test a real hosted exact file, a one-character mutation and an unavailable address, with a real Preview session/wallet; check native assistive technology and live IPFS/GovTool behavior. #317 owns native-language/community acceptance. #316 owns post-handoff signing/submission/recovery and chain-confirmation states; this MR does not claim those are redesigned.

A final fetch advanced target to 2ef43b4a (#325 Preferences). It was merged after the initial push, without history rewriting. Catalog resolution preserves target Preferences and Review namespaces plus hosting; browser timing resolution preserves both new suites. The final-target frontend checks/browser runs below supersede the earlier target's run while backend/queue source and results are unchanged.

Final verification was repeated on Node 26.13.1 (the exact repository engine version), with pnpm 12.21.0, against the #325-integrated head: 1,827 frontend, 770 backend and 125 queue tests pass; backend/queue keep their 34/3 existing environment skips. Types and all three builds pass; 35 production-browser scenarios pass. Test runners were limited to six frontend workers plus one backend worker, then one queue worker. The earlier combined shell batch timed out while its last browser spec was finishing; it completed with 26 passing, no orphan remained, and both browser specs were then rerun separately under Node 26 with exit 0.

The native non-closing related-MR association was read back from project 13 issue 315 and includes !681. The MR's `closes_issues` response is empty. The project's auto-close setting was not changed; descriptions and commits use non-closing Refs only.
