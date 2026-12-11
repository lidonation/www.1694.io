# Automatic Impact actions (#457)

Started 2026-12-01T08:19:39Z. Base and target release/2.0.0.
Requirements and locked contract: [specification](../specs/457-automatic-impact-actions.md).

The read-only Impact query unions cast matches with counted matches before its
single pager and distinct-action summary. Ratification wins over later drop or
enactment; otherwise recorded expiry/drop is the evaluation boundary. Boundary
membership uses start_epoch < evaluation_epoch <= end_epoch. This represents the
option held at the start of the evaluation epoch, not the certificate's date.
Current usable options also list known-open actions at the known chain epoch.
Missing expiration/current epoch withholds open matches; an enactment without a
ratification epoch is not guessed to be either open or ratified in this period.

Counted rows have explicit row_kind/counting choice/counting epoch and an automatic
delegation_period. All vote provenance is null, including view (no invented DRep
link). Summary byAutomatic groups distinct actions by option and marks current;
byDrep/dreps contain cast votes only. The DRep filter and direct DRep mode return
no counted rows. No vote writer, schema, migration or aggregate code changed.
#456's independent by-type/treasury contract remains unavailable on this base;
it must not derive its totals from this expanded list.

Backend/frontend API types and the countedYes/countedNo reference labels agree.
referenceVote maps the raw counted choices to the counted labels, so the legacy
Impact page never shows a counted row as a missed vote and never warns of an
unknown date for one. countedAbstain uses its existing string; countedYes and
countedNo show the generic unavailable-text fallback until #333 adds strings.
#333 owns card adoption, hollow label styling and strings, as the ticket requires.
Do not treat the legacy Impact page as acceptance of these new API rows.

## Verification

Node 26.13.1 and pnpm 12.21.0. Tests use six workers maximum, packages sequential,
with PostgreSQL SQL suites enabled through pg_virtualenv. Fixtures are synthetic;
no live database, db-sync retention or named Preview address was inspected.
The SQL suite covers recorded terminal boundaries, excluded start/early/late
boundaries, ratified-then-dropped precedence, current/past/unknown open actions,
unusable/missing periods, no-confidence choices, mixed cast/count paging, equal
epoch ordering and stable ties, repeated options, DRep/direct filters and no vote
writes. Service coverage protects the option summary and unchanged aggregates.
Frontend coverage prevents rationale publication for every counted reference.

All package type checks, production builds and lint passed (existing lint
warnings outside changed logic remain). Backend HTTP tests: 81 passed, with the
previously documented empty drep-claim suite and full AppModule bootstrap timeout
still failing; no tests were skipped or weakened. Full browser E2E and live
Preview/mainnet acceptance are not run. Remote CI is not checked or manually
triggered. Human manual pipeline jobs remain app-preview and production; neither
was touched. No deployment, merge or runtime configuration change.

## Review and release gates

Inline lido-pr review applies OCR v1.13.13 project/system rules and manually
reviews test files excluded from OCR. The shared GitNexus index resolves one
service controller caller at LOW risk, but lacks mapImpactVote and the reference
components. detect_changes rejects this isolated clone, so a full local diff and
caller review supplies the scope check, not a purported clean graph result.

Governance sign-off on boundary/automatic wording remains #466. Complete source
retention/configuration and Preview checks remain #455 gates. UI strings and
card adoption remain #333. Missing history retains observed coverage, never a
new claim of complete chain evidence. Full-app HTTP infrastructure and the empty
legacy claim suite are baseline verification blockers, not repaired in this MR.
