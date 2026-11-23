# DRep timeline notes

## Contract

Keep the activity route, epoch cursors, entry shapes and non-note events unchanged.
Use the existing optional session and `NoteReader` contract for note selection,
and the existing `noteVisibility` predicate at query time. Legacy query arguments
remain accepted. Anonymous reads remain supported. If a reader lookup fails,
use the anonymous reader. Do not change the schema or deployment configuration.

The browser partitions activity queries by reader and clears accumulated epochs
and cursors when the reader changes. Earlier responses cannot repopulate a new
reader's activity. Continue using the existing request interceptor.

## Tests

- HTTP contract through the optional session guard and disposable PostgreSQL:
  anonymous and session readers, query compatibility, both paging directions,
  reader lookup failure, current delegation and unchanged non-note activity.
- Browser query lifecycle: sign-in, sign-out, reader change, pagination reset and
  late responses; request header via the existing interceptor.
- Local package tests, formatting, lint, type checking and builds.

## Rollout

Maintainer review and Preview verification follow delivery. Production promotion
is a separate maintainer action. No remote services are exercised by the tests.
