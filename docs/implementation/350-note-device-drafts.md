# #350 Note device drafts

Started at 2026-12-02T08:14:32Z. Target: release/2.0.0.

## Contract and requirements

Use the existing profile-drafts IndexedDB helper and unsaved-changes registry.
Profile keys stay byte-for-byte unchanged. Notes append `note` and either `new`
or the note ID to the account / DRep / network / schema key. Stored values are
allowlisted title, text, tags, sharing, links and completed upload receipts;
metadata includes savedAt. No session token, signature, wallet key or File.

- R1: Save typed values promptly and restore only within the exact scope.
- R2: Show browser/device-only, not-on-server and site-data-loss statements.
- R3: Restore timestamp in reader preferences; discard removes only this draft.
- R4: Clear on successful publish/save, never failed requests.
- R5: Reuse the leave guard with create/edit wording and storage-aware copy fallback.
- R6: Session-ended wording and same-account return; stop writes on identity change.
- R7: Preserve profile drafts and native unload protection; use UI SDK/message catalogs.

## Sources and decisions

Ticket #350; linked #285, #278, #310, #349, #326, #354, #355, #242 and #367;
AGENTS.md, CLAUDE.md, CONTRIBUTING.md, root/frontend READMEs; specs 04, 06,
07-release2-stack-decisions and 08; existing persistence, auth, guard and composer
implementations. No .spec or .claude project constitution exists in this fresh
release checkout. Ticket/spec 08 are the applicable feature specification.
English-only strings use a supplemental catalog pending #354. Existing Edit
fields remain; their persistence/status/leave behavior is in scope, not redesign.
Restored work keeps the existing dirty/unload protection until saved or discarded.
An edit discard restores the published baseline rather than deleting published text.
An Edit draft stores the published note version it started from (the
profile store's `baseHash`). A restored draft saves against that version, so a
newer edit from another device is rejected by the server's version check
instead of being overwritten; Discard returns to the published version.
Native tab-close dialogs have browser-controlled wording; in-site dialogs use
note-specific copy. New note drafts contain no unfinished file uploads.

GitNexus calls returned unknown / missing recent symbols; local caller tracing
is authoritative for this checkout, not a clean graph-based impact result.

## Verification

Verified on Node 26.13.1 / pnpm 12.21.0:

- Full frontend unit suite: 294 files / 2,825 tests, exit 0.
- Full lint: exit 0, no errors and 86 existing warnings.
- Application and Cypress typecheck: exit 0. Full Prettier check: exit 0.
- Production build and `pnpm test:note-composer-browser`: exit 0, all 16 tests
  passed on committed application/browser head dffa14ae1. Covers ten viewport/
  theme composer cases, link/long-name checks, reload/discard and same-wallet
  401 recovery at 375 and 1280px. Local API fixtures and stub wallets only.
- 375px light/dark screenshots inspected. No sideways overflow or unreadable
  status line observed. Browser checks include axe for the composer.
- Inline full-diff adversarial review: 29 files, all reviewed, none skipped,
  OCR v1.13.13 rules. Fixed 401 receipt retirement, saved-baseline discard,
  failed-discard retention and reader-formatted timestamp feedback.
- Red-to-green evidence exists for missing storage/hook behavior and the 401
  locked-editor regression. Browser fixture inputs explicitly replace retained
  IndexedDB values between viewport cases.

The shared profile store keeps existing keys unchanged. Metadata legacy cleanup
is imported lazily so merely importing note persistence does not open the legacy
metadata database. No backend/queue, schema, dependency, secret or deployment
change. Unchanged backend/queue checks were not rerun.

MR !772 targets release/2.0.0, based on the release re-fetch at 219640f42. Native
GitLab read-back includes !772 under issue #350 related merge requests;
closes_issues is empty. No closing keyword was used.

Remote CI was not checked, triggered, retried or monitored. Human release jobs
are app-preview when authorized, later production on main, and optionally
weblate_screenshots for #354. No job was touched. Live built-API/real-wallet and
screen-reader acceptance remains #355; translations remain #354.

For the durable human handoff, the lido-html-doc template/checker renders the
single-page report in dark, light and 390px mobile themes. Raw logs and selected
screenshots are retained as a verification archive; scratch tools and generated
browser output are removed after delivery.
