# #468 — editorial source network labels

Target: `release/2.0.0`. Started 2026-12-01T13:34:59Z.

## Requirements and contract

- R1: On Preview, each Ongoing workstreams source whose parsed hostname equals
  a mainnet hostname configured in `externalConfig` visibly says mainnet.
  Include GovTool and every configured explorer; do not maintain a second list.
- R2: The marker is inside the source link and therefore in its accessible name.
  Keep the original URL, source label, external icon and new-tab protections.
- R3: Mainnet builds, Preview destinations, unrelated hosts and lookalike domains
  receive no marker. No change to non-editorial handoffs or article content.
- R4: Add `learn.workstreams.mainnetSource` to all six catalogs, with translated
  drafts using established network terminology. Mark its language inside the
  otherwise English editorial section. Weblate approval is separate.

No new component props, public APIs or content schema changes. Use the existing
configured build network, `CONFIGURED_NETWORK`, not wallet state. Match parsed
hostnames exactly (not suffixes/substrings); tolerate invalid input without
throwing, though the content validator already requires HTTPS sources.

Slices: contract; failing component tests; renderer and six catalogs; local
verification and adversarial full-diff review. No spec-rule or crawl changes.

## Grounding and decisions

Read #468 with all notes, related #337 and its notes, !711 and discussion/diff,
AGENTS, CLAUDE, CONTRIBUTING, root/frontend/content README, localization guide,
translation contract #459, release stack decisions and spec 07 section 8.
The spec exception is already on target. The linked verification HTML returned
404; the ticket, #337 decision record and !711 preserve the applicable decision.
Bounded fresh-checkout/parent discovery found no `.spec` or `.claude` materials;
CLAUDE's referenced constitution/template are absent. This ticket and spec 07
are the current requirements. CONTRIBUTING overrides the root README's stale
GitHub clone advice; the ticket explicitly sets the release target.

GitNexus impact could not find OngoingWorkstreams (UNKNOWN). Direct source search
finds the Learn page, development fixture and component tests. Do not claim an
indexed clean bill of health. The graph server is separate from this checkout.

Question window: use ticket target and scope; existing badge styling; no URL
rerouting, article edits, other network-handoff changes or new dependencies.
Classified as a fix to existing behaviour; no time entry.

## Verification and handoff

- Test-first: 12 missing-marker cases failed, 15 existing/negative cases passed.
  Final component suite: 27 pass, including all four configured mainnet hosts,
  both site networks, every Preview host, lookalikes, URL normalization,
  configuration changes, six languages, accessible names and unchanged URLs.
- Final frontend: format, lint (0 errors, 87 existing warnings), both TypeScript
  projects, 2,454 tests in 251 files and Preview/mainnet production builds pass.
  Use `pnpm test --maxWorkers=3` on a loaded computer. A 6-worker run alongside
  a build hit the existing gallery axe test's 5-second timeout; a complete
  3-worker rerun passed without changing tests or timeouts.
- Backend: nonmutating format, lint, typecheck, build and 1,047 unit/SQL tests
  pass. Queue: the same checks and 223 tests pass. SQL tests used a disposable
  PostgreSQL instance; no shared database was touched.
- Backend HTTP: 81 tests pass with ACTIVITY_TEST_DATABASE_URL,
  TIMELINE_TEST_DATABASE_URL and NOTES_TEST_DATABASE_URL pointing at isolated
  PostgreSQL. App bootstrap times out resolving the default database hostname;
  the claim file contains no active tests. Queue HTTP app bootstrap also times
  out. Those three failures reproduce on untouched target 5de57c5c. No backend
  or queue source/test changes are part of this MR.
- Built-site browser method: start the production server on an isolated port;
  visit `/learn/cip-1694` in en/de/ja/sw/zh/vi at 375 and 1280 pixels in light
  and dark. On Preview, check each historical GovTool source's visible marker,
  accessibility-tree name, >=4.5:1 marker contrast and no page overflow/errors.
  Repeat on a mainnet build and require zero markers. All 48 journeys pass.
  These checks are not a claim of manual screen-reader or language approval.
- Target refreshed and rebased before first push. The target's entrypoint
  placeholder regression test passes all 33 checks. No history rewrite after
  push, remote CI monitoring, merge or deployment.
- Full-diff adversarial review used OCR 1.13.13 rules and covered all nine files,
  including its default-excluded test file. Zero outstanding findings.
  GitNexus detect_changes cannot inspect this isolated checkout; direct diff
  inspection and local tests are the available evidence.
- No new dependencies, migrations, secrets, variables or flags. Human release
  jobs remain `app-preview`, then `production` through the usual promotion.
  Optional protected `weblate_screenshots` requires `build_frontend` and the
  configured scoped token; community language approval stays in Weblate.
