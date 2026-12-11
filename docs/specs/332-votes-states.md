# #332 — Votes recovery contract

Target: `release/2.0.0`.

## Requirements and slices

- R1 First request: record and five card placeholders, usable filters, no invented counts/provenance; retryable initial outage, including public HTML.
- R2 Successful eligible-empty versus filtered-no-match; retain invariant totals; Clear filters resets page and focuses Vote.
- R3 Stale if >24h OR >=2 epochs behind. Unknown provenance is not fresh. Retain exact successful provenance/cards through checking/failure; deduplicate retry without background focus theft.
- R4 Independent reference/title, tally and summary failures preserve chain vote/ID. One reference warning; null totals unavailable, genuine zero has no division bar.
- R5 Unknown absent vote retains hollow no-vote/status-unknown wording; no date/rationale; one did_not_vote filter.
- R6 Reuse verified vote-anchor rationale states and safe file link. Item retry preserves list selection and healthy data.
- R7 Explicit page-end recovery retains filters. Absent target clears target/fragment/filters; failed lookup retains target. Use atomic locator page, no page scan or second list fetch.
- R8 Ignore obsolete URL responses, preserve select focus, restore focus after removed recovery, one polite transition announcement.
- R9 Public state text/canonical/locale/network; six glossary-consistent catalog drafts, no design fixture controls in production.

Slices: contract; list states/provenance/recovery; six catalogs and regression tests;
production browser/SSR checks; full local checks and inline adversarial review.

## Locked shapes and sources

Reuse `DRepGovActionsVotes` and the atomic #452 location union unchanged.
`VotesOpening.failed` marks a failed anonymous server read, distinct from empty.
The existing query/cache owns list requests and retains successful snapshots;
no parallel cache or client-side target scan. Staleness uses response provenance,
never browser fetch completion time. Provenance up to five minutes ahead of
the reader's clock counts as known (clock skew); later is unknown. A bootstrap
DRep row is never offered a tally retry. Shared Alert can opt out of its own live
region when a composition supplies a single transition announcer; default is
unchanged. Rationale/tally renderers remain shared. Tally retry uses the existing canonical
proposal-tally hook, disabled until requested and never seeded from the list
row (a list row is not a canonical tally and must not enter the shared cache);
only the item's tally cache refreshes. It does not reread the record or change
its totals, URL, cards or provenance. Healthy record refreshes must supersede
any older local tally cache. The approved design's local tally retry is retained
alongside local rationale retry.

#465 owns real screen-reader/browser acceptance; #336 owns native-language review.
