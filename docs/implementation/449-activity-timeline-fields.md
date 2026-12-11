# Site-wide Timeline fields (#449)

Target: `release/2.0.0`. Source: [work item 449](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/449). Started 30 November 2026 at 05:18:53 UTC. No UI, indexer, deployment, remote CI trigger or merge is part of this work.

## Contract and decisions

The current `timelineRecordSql()` already returns a note `preview`: tags removed with the existing PostgreSQL regular expression, then the first 280 characters. Both feeds now use `TIMELINE_NOTE_PREVIEW_SQL` and the single `TIMELINE_NOTE_PREVIEW_LENGTH` constant. This deliberately preserves the Timeline's text treatment, including its existing whitespace/entity behavior. Consumers render it as text, never HTML. Short notes can fit completely within the preview; no `content` field or unbounded note body is emitted.

`timelineVoteReferenceSql()` builds the same action/status and nullable rationale URL/hash in both feeds. The vote/proposal/metadata joins already existed; no new joins are required for these fields. No rationale document is fetched. The shared TypeScript action/rationale/preview fields remain optional. The exported activity response schemas accept both legacy and enriched payloads; they do not introduce response stripping into the existing controller.

`ActivityService` uses `getVoteFreshness()` through the already-imported `BlockfrostModule`. Only the validated `chainEpoch` is exposed, including null on unavailable or invalid provider results. The reader coalesces and caches for 60 seconds per data source; the original 15-second first-page cache remains independent. The vote sync marker is never labeled as feed freshness. No epoch is inferred from event timestamps. Cursor SQL, scope, bounds, ordering, grouping, and head semantics are unchanged; the epoch adds parameter 8 solely for action status.

No exclusions were received in the five-minute question window. The explicit release target and full backend-only ticket scope were retained. The absent historical `.claude/docs` constitution/template is acknowledged by the existing site-wide activity spec; current tracked release specs govern. No production or shared database was read or changed.

## Requirements and evidence

| ID | Requirement | Retained tests | Implementation |
| --- | --- | --- | --- |
| R1 | Same action status and rationale references, never rationale body | `backend/test/activity.e2e-spec.ts`: HTTP reference payload and all six status outcomes; existing `drep-timeline.e2e-spec.ts` | Shared vote-reference SQL; `02219116` |
| R2 | Same bounded note preview, public/nondeleted notes only, no content field | Activity HTTP payload/privacy fixture and unchanged DRep Timeline visibility/preview tests | Shared preview SQL; `02219116` |
| R3 | Validated nullable chain epoch, no inferred epoch | `backend/src/activity/activity.service.spec.ts`: valid, zero, invalid and failed provider tips; HTTP response | Shared freshness reader; `02219116` |
| R4 | New fields optional and additive | `backend/src/activity/activity.schemas.spec.ts`: legacy/enriched response, Unicode bound and invalid epoch | Contract `fde042b3`, schemas `02219116` |
| R5 | Full older/newer walks and adjacent anchored pages with grouping off/on | Extended existing exhaustive cursor test compares complete enriched payloads, not only IDs | No paging algorithm change; `02219116` |
| R6 | Preserve cache/head/group/privacy behavior | Existing activity cache, head, groups, withdrawal, privacy and microsecond tests | Existing logic retained; `02219116` |
| R7 | Plans at limits 7/100 and current spec | Indexed-read E2E test exports sixteen JSON plans | Plan record below; site-wide activity spec updated |

The enrichment HTTP test was red before implementation (missing chainEpoch); the response-schema tests were red before their implementation (schema absent). No existing test is skipped, removed or weakened. The original limit-7 read bound stays 4,000 row visits; the added limit-100 check scales it by 100/7 because grouped pages preserve whole UTC days. In this fixture a day contains 144 delegations, so 100 grouped rows can legitimately read more than 4,000 raw members.

## Query plans

PostgreSQL 17, connection-local TEMP fixtures on an isolated local database. Historical load: 20,000 votes and 20,000 delegations, plus the existing small fixture. Local test indexes mirror the rollout indexes. Proposal fixture: one row; metadata fixture: one row. These are synthetic execution plans, not production capacity measurements.

[Full sixteen JSON execution plans](https://qm.2lovelaces.io/files?file=0cd5be7256314fccb46bb88897689c9a).

| Limit | Mode | First / older / newer / at execution ms | Vote/event row visits in the same order |
| --- | --- | --- | --- |
| 7 | Raw | 1.030 / 1.089 / 1.395 / 0.918 | 36 / 45 / 35 / 45 |
| 7 | Grouped | 5.517 / 9.554 / 4.539 / 8.429 | 901 / 1,489 / 608 / 1,489 |
| 100 | Raw | 4.401 / 5.698 / 1.857 / 4.161 | 408 / 417 / 111 / 417 |
| 100 | Grouped | 85.399 / 84.752 / 6.513 / 94.388 | 14,944 / 15,532 / 713 / 15,532 |

All vote/event scans use index/index-only or bitmap-heap paths, not history-wide sequential scans. Proposal lookups use their primary-key index. The planner sequentially scans the single metadata fixture row; this is the pre-existing metadata join, not an added full-history join. Grouped cost follows bounded whole-day volume and requested limit. No operator index/schema change is introduced.

Reproduce from `backend/` with a disposable database supplied via `ACTIVITY_TEST_DATABASE_URL`:

```sh
ACTIVITY_PLAN_OUTPUT_DIR="$PWD/../activity-plan-output" pnpm exec vitest run --config test/vitest-e2e.config.mts test/activity.e2e-spec.ts --maxWorkers=1
```

Remove the local evidence directory after publishing the plans. Neither the test nor this work runs operator commands against a remote database.

## Local verification and baseline blockers

Runtime: Node 26.13.1, pnpm 12.21.0, frozen lockfiles. Test runners use six workers; each PostgreSQL suite has its own TEMP connection or random schema.

- Backend: 924 unit/SQL tests pass. Activity + DRep Timeline: 38 PostgreSQL/HTTP tests pass. The four runnable isolated E2E suites pass 70 tests together. Format, changed-file lint, type-check and build pass. Changed files have zero lint warnings. Repository-wide lint has inherited warnings outside these files.
- Frontend: 2,088 tests, format, lint, both type-checks and production build pass, including 112 generated pages. No frontend source was changed. Existing lint warnings remain.
- Queue: 223 tests pass with all applicable isolated SQL URLs supplied; format, lint, types and build pass. No queue source was changed. Existing lint warnings remain.
- Full backend E2E command remains red in two pre-existing suites. `app.e2e-spec.ts` tries the default `web_db` host and local Redis, then times out. `drep-claim.e2e-spec.ts` is entirely commented out and has no test suite. Both failures reproduce from an untouched archive of `991cb6e7`; no test/config workaround is committed. This prevents claiming an entirely green full repository suite.
- Remote CI not checked, not triggered manually, not watched. Existing manual `app-preview` and `production` deploy jobs remain for a human under their configured rules. Indexer deployment jobs are pipeline-triggered and unrelated to this change; none was triggered.

## Review and rollout

GitNexus remote index lacked these newer symbols. A local graph rebuild resolved the direct callers: shared note/vote query helpers affect the site-wide feed and DRep Timeline, flagged HIGH and disclosed before edits; service/source/record changes are LOW. FTS was unavailable but graph impact/change detection worked. Generated guide changes were restored. OCR 1.13.13 delegation rules govern the full diff, including default-excluded test files. No model review job was launched.

Keep this change Draft while the full backend E2E baseline gate remains unresolved. No issue status change before Ready, no closing keyword, no merge or deployment. There are no new environment variables, migrations, backfills, or manual operations specific to this feature. Existing rollout index prerequisites in the site-wide activity spec remain unchanged.

Before publication the release target advanced from `991cb6e7` to `a67c32ea` (including #444). The feature was rebased before its first push, retaining the target changes. Local verification is repeated on that integrated tree.
