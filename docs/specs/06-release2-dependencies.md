# Release 2.0 dependency baseline

## Source and scope

Darlington requested on 18 November 2026: target `release/2.0.0`, update all packages to their latest versions, and remove dependencies the rebuild no longer needs. This covers `frontend`, `backend`, and `queue-backend`. Current wallet, governance, editing and indexing behaviour remains in scope; deleting working screens is not.

The registry's `latest` distribution tags were audited on that date. Experimental/nightly versions are not selected. An upstream `latest` tag that is itself a beta (MUI Lab) is recorded rather than silently replaced with an unrelated API.

> **Amended 21 November 2026** by [`07-release2-stack-decisions.md`](07-release2-stack-decisions.md): pnpm replaces Yarn 1 and Vitest replaces Jest (S8, S9); the frontend serialization library is replaced by Mesh (S7); the backend moves to Zod (S10).

## Requirements

- **R1:** Branch from and open one MR into `release/2.0.0`; no merge, deployment, or manual remote CI action.
- **R2:** Upgrade all retained direct dependencies and their lockfiles to the audited recommended versions. Record any peer-compatibility exception rather than forcing an unsupported dependency tree.
- **R3:** Remove only dependencies verified unused, type-only remnants with no runtime role, or tooling superseded by the migration. Keep dynamically loaded runtime/peer dependencies (PostgreSQL, Nest's Express adapter, reflect-metadata, Emotion).
- **R4:** Migrate framework/library APIs and tooling while preserving API shapes, database schema, query keys, hook return names and existing wallet/governance actions.
- **R5:** Run frozen-lock installs, lint, type checks, tests and production builds in all affected packages; document pre-existing failures separately. Update the changelog and operational runtime documentation.

## Shared compatibility contract

- Runtime: Node **26.13.1 LTS**, tested locally and pinned in application images and Node-based CI checks. No database/Redis or deployed infrastructure upgrades.
- Package manager: pnpm **12.21.0**, pinned in each `packageManager` (with its sha512) and installed as that exact release in images and CI. Each package keeps its own `pnpm-lock.yaml` and a settings-only `pnpm-workspace.yaml` (no shared workspace; see the amendment below). Yarn 1 is no longer used.
- Compiler exception: TypeScript **6.0.3** is the newest release supported by the current TypeScript ESLint parser (`>=4.8.4 <6.1.0`). Registry `latest` is 7.0.2; forcing it would violate the parser's supported peer range. Revisit this explicit exception when the parser supports 7.
- Frontend query cache: migrate legacy `react-query` to `@tanstack/react-query`. Existing query keys and public hook result names remain unchanged. Preserve previous-page placeholder behaviour and mutation invalidation. Migrate removed query callbacks without losing timeline merging/notifications.
- Framework changes: adopt current Next/React, next-intl, MUI and Nest integration APIs. Preserve English/German routing, standalone frontend output, and runtime public-environment substitution.
- Cardano: upgrade Mesh and serialization libraries; preserve transaction/witness encoding and signature verification. Do not submit transactions or connect to production services for verification.
- Backend validation: Zod 4 is the single validation library; `joi`, `class-validator` and `class-transformer` are removed and request input is validated per argument. Rules, error shape and the endpoint table: [backend request validation](backend-request-validation.md).
- Database: update TypeORM/pg and adapt code/configuration if required; introduce no schema migration or data reset.
- Tests: retain test coverage and meaningful lint/type rules. Vitest APIs are imported explicitly (no injected globals) and Cypress types stay in their own project, instead of suppressing their conflicts. Replace obsolete test transforms only with equivalent supported coverage.

## Slices

1. Establish the release/registry/runtime contract and clean baseline results.
2. Upgrade server/queue dependencies, compiler/test/lint integration and production builds.
3. Upgrade frontend dependencies; remove unused editor/monitoring/cookie/scroll packages and migrate framework/query APIs.
4. Reconcile shared runtime/CI/docs and perform full regression/adversarial review.

## Guidance provenance

Read root/package READMEs, CONTRIBUTING.md, AGENTS.md, CLAUDE.md, manifests, lockfiles, compiler/lint/test-runner/Next/Nest configs, Dockerfiles, CI jobs, the checked-in UI/rebuild specs and roadmap. The referenced `.claude/docs/project-constitution.md`, `.claude/docs/specs/` and style-guide directories are absent; this checked-in spec follows the existing `docs/specs/` convention instead. The user's release target overrides the contribution guide's generic `dev` target. No issue number was supplied for this separate modernization request; do not associate it with the earlier token ticket.

## Rollout

Manual preview deployment and smoke checks after release integration; production only after maintainer release promotion. No new settings, migrations or remote jobs are introduced by the dependency update itself.

## Audited editor removal decision

The live note forms use `MarkdownEditor` (textarea, Markdown preview and attachment toolbar). `PostTextareaInput` has no callers or route imports; it was the only runtime consumer of MDX Editor. Remove that orphan and the unused MDX package as well as Tiptap. Preserve the optional insertion boundary in `src/models/editor.ts` (`insertMarkdown`/`focus`) for the working attachment forms instead of importing a vendor's large editor interface. Verify formatting/attachments remain wired to the existing Markdown path. This is a refinement of R3, not removal of the live note editor.

## BullMQ scheduler transition contract

`queue-backend/src/scheduler/recurring-jobs.json` is the single definition of the five pre-existing schedules, their stable IDs, names, cron patterns, payloads and retention. The runtime uses BullMQ 6 `upsertJobScheduler`. Before deploying 6 over an existing 5 installation, stop the old workers and use the dry-run-first migration helper against the old 5 library to convert only the exact legacy repeat keys. Never purge Redis or unrelated jobs. This operational transition is required; no deployed Redis is touched by this change.

## Frontend serialization library removal

Darlington decided for 2.0.0 to remove `@emurgo/cardano-serialization-lib-asmjs` from the frontend and use MeshSDK, already a dependency, for everything it did. The backend's `@emurgo/cardano-serialization-lib-nodejs` is out of scope.

- `frontend/src/lib/cardano/` holds the replacement: `address.ts` (CIP-19 address hex/bech32, reward addresses, key hashes on `bech32`/`blakejs`), `governance.ts` (certificates and votes as plain data applied to a `MeshTxBuilder`) and `transaction.ts` (UTxO conversion, unsigned transactions, witness assembly).
- Only `transaction.ts` imports Mesh at runtime, and the transaction handler and context load it with `import()`. Keep it that way: the Mesh core (cardano-sdk, libsodium, scalus) is several MB, and a static import puts it in every page's first load. A parity test guards the boundary.
- Next's Webpack `asyncWebAssembly` experiment, `.wasm` rule and client `fs`/`net`/`tls`/`crypto` fallbacks served the serialization library and are removed; client and server output sizes are identical with and without them. `next build --webpack` is kept; a Turbopack move is a separate decision.
- `frontend/src/tests/lib/cardano/cslFixtures.json` was generated from the CSL code paths before removal; `meshParity.test.ts` documents how and asserts the Mesh output against it. The fixtures cannot be regenerated after removal; extend them only with values computed independently.
- Mesh 1.9.1 attaches an empty auxiliary data map to every transaction. `NoEmptyAuxiliaryDataSerializer` drops it (also from fee estimation) so unsigned bodies match CSL's. Re-check this when Mesh is upgraded; the parity tests fail if the behaviour changes.
- Intentional differences: stake registration uses certificate 0 (`stake_registration`, implicit key deposit) instead of Conway certificate 7 (`reg_cert`, explicit deposit), because Mesh offers only the former; the fee is the exact minimum instead of CSL's 4-byte padding; random-improve coin selection may choose different inputs when several qualify.

## Amendment: pnpm and Vitest (21 November 2026)

Darlington decided for release/2.0.0 to move all three packages from Yarn 1 Classic to pnpm and from Jest to Vitest, in one change.

- **Independent packages, not a workspace.** Each image builds one package from its own directory with its own lockfile, and the packages share no source except the queue integration test's import of one backend migration. A workspace would tie three deploy units to one lockfile and a root build context for no shared code, so each package keeps its own lockfile; its `pnpm-workspace.yaml` only carries settings.
- **Strict `node_modules`.** No `shamefully-hoist` or `public-hoist-pattern`. Imports that worked only through Yarn's hoisting are declared: backend `express`, `body-parser`, `dotenv` (runtime imports; `express` is also emitted by decorator metadata) and `@types/body-parser`; frontend `katex` (its stylesheet is imported directly). `katex` is pinned to 0.16.22, the version `rehype-katex@7` renders with (`^0.16.0`), so markup and stylesheet match; npm `latest` 0.19.x is outside that range. A type-only `@mui/system` import now comes from `@mui/material/styles`, which re-exports it.
- **Build scripts.** pnpm 12 runs dependency lifecycle scripts only for packages approved in `allowBuilds` (the pnpm 11+ replacement for `onlyBuiltDependencies`, which pnpm 12 ignores) and fails the install on any unreviewed one. Approved: `msgpackr-extract` (services); `@parcel/watcher`, `@swc/core`, `cypress` (frontend). Denied: `chacha-native`, whose optional native build already failed under Yarn on Node 26; `chacha` falls back to its JavaScript implementation, as before.
- **Runtime-portable scripts.** Production images contain npm but not pnpm, so package scripts that call other scripts keep `npm run` (with `--` before arguments) and work in a pod.
- **Vitest.** Vitest 5 with Vite 8, whose Oxc transform emits the decorator metadata Nest's dependency injection needs (no SWC plugin). The frontend uses jsdom and the ui-sdk skill's setup; Next-specific transforms are replaced by aliases for `@/` and SVG, Oxc JSX for `.js` files, and inlining `next-intl` so its extensionless `next/navigation` import resolves. Test counts are unchanged from the Jest baseline.
