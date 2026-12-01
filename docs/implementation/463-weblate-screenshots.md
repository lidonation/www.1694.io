# Weblate screenshot capture (#463)

## Contract

Target: `release/2.0.0`. English running-site captures at 375 and 1280 px,
backed by the existing isolated profile, directory, Timeline and Votes fixture
runners. Screens are named by suite, state and width, never by a timestamp.
Capture builds are test artefacts, never deployable images.

- R1: Reuse fixture runners and record formatted message keys only in capture mode.
- R2: Pair each English PNG with its visible rendered keys in a versioned manifest.
- R3: Create or replace screenshots by stable name in the configured English
  Weblate translation, and reconcile their unit associations by dotted JSON context.
- R4: A manual, protected release-branch job captures then uploads, with its token
  supplied only to the upload process; serialize uploads to prevent duplicate creation.
- R5: Reject incomplete runs: both widths for each state, Timeline coverage, and
  all `governanceReference` and `preferences` leaves represented at each width.
- R6: Normal production chunks contain no capture runtime or capture endpoint.

Manifest v1: `{version: 1, screenshots: [{name, file, width, keys}]}`.
`file` is relative to the manifest directory, `name` includes the width, and
`keys` are sorted, unique dotted English catalog keys. Upload is all-or-fail:
validate local coverage, files, remote contexts and name uniqueness before writing.
No fuzzy matching against English source strings.

## Sources and boundaries

Read #463, both linked issues (#461 and #336), their discussions, the #336
translation handoff, repository AGENTS/CLAUDE/CONTRIBUTING/README, localization
foundation, release stack decisions and existing browser fixture code. The
`.claude` constitution/spec paths mentioned in CLAUDE.md are absent in the clone;
the ticket and this contract are the implementation specification. No adjacent
project instructions were present in this isolated checkout.

The Weblate unit screenshot association requires Weblate 2026.10 or later.
The REST payloads and image replacement route were checked against Weblate's
upstream `weblate/api/views.py` and `serializers.py`; online documentation returned
403. Live deployment, reviewer approvals and the #461 trial remain separate.
