# Tally correction evidence, revision 2397

Design-only follow-up to #439. See [spec 07 section 18.1](../../07-activity-and-governance.md#181-remaining-page-completion-29-november-2026-revision-2397) for the human-readable scope, sources and limits.

- `projection.json`: exact affected-board inventory; 917 corrected sentences on 403 boards.
- `write-receipt.json`: revision-guarded atomic writes from 2387 to 2397.
- `all-pages-check.json`: all 27 pages scanned, including unchanged page 16.
- `native-render-check.json`: 18 native renders, per-board changed text IDs and fit results; 1,701 DOM text blocks, zero measured failures. Native paths are not DOM text measurements.
- `prototype-check.json`: 27 body rows checked at five widths in light/dark, with geometry, text fit and computed contrast checks.

Large source snapshots, native images and external-generator source are stored durably in Files, linked by the specification, not duplicated into the application repository. Initial untouched-page snapshots and exact changed-page readbacks form the final scan set. Readback verifies the scoped plan and stable IDs/interactions; this is not execution of all prototype journeys.
