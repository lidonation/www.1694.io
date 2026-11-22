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
- Package manager: Yarn **1.22.22** remains the existing, current npm distribution; the three independent lockfiles stay independent.
- Compiler exception: TypeScript **6.0.3** is the newest release supported by the current TypeScript ESLint parser (`>=4.8.4 <6.1.0`). Registry `latest` is 7.0.2; forcing it would violate the parser's supported peer range. Revisit this explicit exception when the parser supports 7.
- Frontend query cache: migrate legacy `react-query` to `@tanstack/react-query`. Existing query keys and public hook result names remain unchanged. Preserve previous-page placeholder behaviour and mutation invalidation. Migrate removed query callbacks without losing timeline merging/notifications.
- Framework changes: adopt current Next/React, next-intl, MUI and Nest integration APIs. Preserve English/German routing, standalone frontend output, and runtime public-environment substitution.
- Cardano: upgrade Mesh and serialization libraries; preserve transaction/witness encoding and signature verification. Do not submit transactions or connect to production services for verification.
- Backend validation: Zod 4 is the single validation library; `joi`, `class-validator` and `class-transformer` are removed and request input is validated per argument. Rules, error shape and the endpoint table: [backend request validation](backend-request-validation.md).
- Database: update TypeORM/pg and adapt code/configuration if required; introduce no schema migration or data reset.
- Tests: retain test coverage and meaningful lint/type rules. Isolate Jest and Cypress ambient types instead of suppressing their conflicts. Replace obsolete test transforms only with equivalent supported coverage.

## Slices

1. Establish the release/registry/runtime contract and clean baseline results.
2. Upgrade server/queue dependencies, compiler/test/lint integration and production builds.
3. Upgrade frontend dependencies; remove unused editor/monitoring/cookie/scroll packages and migrate framework/query APIs.
4. Reconcile shared runtime/CI/docs and perform full regression/adversarial review.

## Guidance provenance

Read root/package READMEs, CONTRIBUTING.md, AGENTS.md, CLAUDE.md, manifests, lockfiles, compiler/lint/Jest/Next/Nest configs, Dockerfiles, CI jobs, the checked-in UI/rebuild specs and roadmap. The referenced `.claude/docs/project-constitution.md`, `.claude/docs/specs/` and style-guide directories are absent; this checked-in spec follows the existing `docs/specs/` convention instead. The user's release target overrides the contribution guide's generic `dev` target. No issue number was supplied for this separate modernization request; do not associate it with the earlier token ticket.

## Rollout

Manual preview deployment and smoke checks after release integration; production only after maintainer release promotion. No new settings, migrations or remote jobs are introduced by the dependency update itself.

## Audited editor removal decision

The live note forms use `MarkdownEditor` (textarea, Markdown preview and attachment toolbar). `PostTextareaInput` has no callers or route imports; it was the only runtime consumer of MDX Editor. Remove that orphan and the unused MDX package as well as Tiptap. Preserve the optional insertion boundary in `src/models/editor.ts` (`insertMarkdown`/`focus`) for the working attachment forms instead of importing a vendor's large editor interface. Verify formatting/attachments remain wired to the existing Markdown path. This is a refinement of R3, not removal of the live note editor.

## BullMQ scheduler transition contract

`queue-backend/src/scheduler/recurring-jobs.json` is the single definition of the five pre-existing schedules, their stable IDs, names, cron patterns, payloads and retention. The runtime uses BullMQ 6 `upsertJobScheduler`. Before deploying 6 over an existing 5 installation, stop the old workers and use the dry-run-first migration helper against the old 5 library to convert only the exact legacy repeat keys. Never purge Redis or unrelated jobs. This operational transition is required; no deployed Redis is touched by this change.
