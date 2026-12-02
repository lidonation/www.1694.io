# #354 — Notes localization and Weblate review preparation

Started: 2026-12-02T16:09:33Z. Target: `release/2.0.0`.

## Locked contract

- R1: Put the complete Notes tab, detail, composer, draft, deletion, response and global-page message inventory in all six canonical catalogs; preserve ICU arguments and glossary terms, with no new English-copy exceptions.
- R2: Runtime pages, nested providers, metadata and shell recovery dialogs use the selected locale, not English-only supplemental catalogs. Authored titles, body, responses, tags, names and file names stay unchanged.
- R3: Counts/plurals render at 0, 1, 2 and 11 using the locale; reaction bars/buttons share words. Markdown hint interpolates the translated Add an image label. Upload-quota copy is shared. Write/Edit storage-loss notices retain their conditional meaning.
- R4: Extend the existing isolated Weblate capture flow to real Notes components/states at 375 and 1280 px; include narrow layout checks and the wide preview, with no capture routes in ordinary production.
- R5: Record a named human reviewer and date per language, with community corrections/approval in Weblate. All six are pending until supplied; technical checks and generated drafts are not approval.

## Sources and decisions

Read #354 including its 30 November amendment and all comments; linked build,
design, localization and Weblate tickets; README, CONTRIBUTING, AGENTS, CLAUDE,
localization/translating guides, release stack specification, Notes spec and the
#459/#463 contracts. The isolated checkout contains no `.spec` or `.claude`
constitution/spec directory referenced by CLAUDE. No adjacent project guidance.
The 30 November Weblate amendment supersedes per-language correction MRs.
One preparatory implementation MR does not claim to finish community review.
No reviewer recruitment or outside contact; Darlington supplies reviewers (#462).
The question window offered these defaults; no reviewer evidence supplied.

GitNexus queries returned unrelated graph results and impact lookups cannot find
current Notes symbols (UNKNOWN). Direct caller/diff review and local tests are
used instead; no clean graph-based safety claim.

Slices: contract; catalogs/guards; runtime locale wiring; capture/browser checks;
whole-diff review and handoff. No schema, backend API, auth or deployment change.

## Community review record

| Language | Reviewer | Date | Weblate approval |
| --- | --- | --- | --- |
| English | Pending | Pending | Pending |
| German | Pending | Pending | Pending |
| Japanese | Pending | Pending | Pending |
| Swahili | Pending | Pending | Pending |
| Vietnamese | Pending | Pending | Pending |
| Simplified Chinese | Pending | Pending | Pending |

## Blockers

R5 requires actual human review; no automated substitute is acceptable. Keep the
MR Draft and the issue unchanged until community acceptance is evidenced.
The existing protected manual `weblate_screenshots` job requires a scoped token
and human authorization; do not trigger it or deploy during this run.

## Implementation and verification

There are 317 Notes-scope leaves per canonical locale: profileNotes 63,
noteComposer 110, noteDetail 35, noteDraft 24, noteDelete 16, noteResponses 49
and globalNotes 20. Six English-only supplemental files and the composer/delete
providers were removed. The root catalog now supplies pages, recovery dialogs,
metadata and accessible names without pinning English language attributes.
Authored values remain untouched. Existing CSV glossaries were applied; 25 stale
glossary-debt entries were pruned, with no new English-copy/debt exceptions.

Drafting used the complete English inventory, existing locale terminology and
CSV glossaries. Human language approval is not inferred. Review restored all
three possible unavailable causes in every draft and preserved preformatted
count arguments, including grouped values and the loading ellipsis. More-response
counts use raw numbers with ICU plurals. The editor reuses the response uploader's
single quota message for HTTP 429; unit and browser tests retain authored text.

The Weblate orchestrator now includes the existing production note-composer
fixture runner. Notes captures cover 14 stable states at both widths, including
all seven dialogs, and associate only rendered English keys. Modal images use a
720px viewport rather than stitched full-page images; association is restricted
to the visible modal. Ordinary pages retain full-page capture. The manifest gate
requires representation of all six Notes UI surfaces at each width, not coverage
of every leaf. Rare/transient errors and complete per-unit screenshot coverage
remain unverified, as does authenticated Weblate upload/reviewer acceptance.
The whole five-suite capture orchestrator and live upload were not run here.

Local verification uses Node 26.13.1 and pnpm 12.21.0. All 3,002 frontend tests
passed in 313 files with four workers. A concurrent run exposed two pre-existing
hook-test fixture races: interacting before passive subscriptions settled, and
editing before asynchronous clear finished. Fixtures now flush React effects and
await clear completion; assertions and timeouts were not weakened and no retries
were added. The final hook fixture also passes its focused seven tests and lint.
Frontend format, lint and both type projects pass with 81 pre-existing warnings,
including the existing react-hook-form compiler-skip warning on NoteComposer’s
unchanged watch call. No lint rules were disabled. Backend/queue code is untouched and their suites were
not rerun. No claim of whole-system, real-wallet or screen-reader acceptance.

The built-site locale matrix covers the list, Write, public reading, own-delete
dialog and Markdown/image hint at 375 and 1280 px in all six languages. Public
reading avoids the intentional restricted-content teardown on window refocus.
Normal Notes publishing/editing/device recovery journeys also cover the existing
320/375/768/1280/1536px and light/dark cases. Full-page modal stitching was found
by image inspection and replaced with viewport capture; screenshots are context,
not Penpot parity or language approval. Final exact counts and durable evidence
are recorded in the MR description.

Inline adversarial review uses OCR 1.13.13 over the full diff, including all
excluded tests and deleted catalogs. GitNexus change detection sees a different
checkout and reports zero despite this diff; it is not safety evidence. Native
issue/branch Development linking is unverified; retain only non-closing Refs.
No merge, deployment, remote CI trigger/retry/watch, reviewer-rights change or
issue-status change. Remote CI is not checked.

### Human steps

- Darlington supplies one reviewer per language through #462. Record actual names,
  dates and Weblate approvals; all six rows above remain pending.
- An authorized human runs the protected `weblate_screenshots` job with a scoped
  screenshot token, checks both-width associations and rerun replacement, and
  completes any missing per-unit contexts. Do not equate this with approval.
- `app-preview` and `production` are existing manual deployment jobs. Neither was
  triggered, and routine release deployment is not billed again for this MR.
