# Recovered DRep names

## Problem

The Cardano gateway sometimes cannot download a DRep's metadata document. It reports an error such as `HTTP_RESPONSE_ERROR` and returns no document. On 2026-12-23, 11 of the top 192 directory rows had no name for this reason. Seven of them (including HOSKY, Blockjock and Brave) are IPFS documents that our own IPFS gateway serves, with bytes that match the on-chain hash.

The profile already recovers these documents. The directory does not, so it shows "Name not loaded". The gateway's search index has no name for these DReps, nor for DReps with [unverified names](unverified-drep-names.md), so neither group can be found by name. A single unnamed search result also triggers the page-wide "Names and pictures could not be loaded" warning.

## Behaviour

- **One recovery path.** `recoverAnchor` (`backend/src/drep/gateway-drep-profile.ts`) serves the profile and the directory. When the gateway could not load an IPFS document, it reads the document from our IPFS gateway and checks its blake2b-256 hash.
  - Hash matches: the document is verified. The row is `loaded`, with its full metadata and no badge.
  - Hash does not match: the unverified-name rule applies (name only, with the badge).
  - Document cannot be read: the row stays `unavailable`.
- Recovered documents are cached for 5 minutes and failures for 1 minute, at most 64 entries. Concurrent reads share one fetch.
- Only IPFS anchors are recovered. The unverified-name rule for hash mismatches on other URLs is unchanged.
- **Search results.** A result without an indexed name is resolved from its gateway profile through the same path. A DRep that never published metadata is reported as `none`, not `unavailable`.
- **Search by name.** `DrepNameIndex` keeps, in memory, the names of DReps the gateway could not name. It walks the numbered directory at startup and every 15 minutes. It stores names and list fields only, never documents, and writes nothing to the database.
  - Matching ignores case and accents, and matches any part of the name. The status, type and retired filters apply, using values that can be up to 15 minutes old.
  - The walk keeps its own document cache, so it does not evict the documents cached for visitors.
  - Matches come before the gateway's results, in the chosen sort order among themselves. The gateway's results do not carry their voting power, so the two lists cannot be merged into one order. Totals and page offsets count both lists.
  - If a refresh fails, the previous index keeps serving and the refresh is retried after 1 minute. If only a document cannot be read, its last name is kept while the on-chain hash is unchanged. Until the first refresh finishes, search returns the gateway's results only.
- **Warning.** The page-wide names warning needs at least three unnamed rows, as well as at least half of the page.

## Test cases

- Directory: an IPFS row with a failed download and a matching hash is `loaded`, with its picture and other fields. A mismatched hash gives `unverified` with the name only. A failed read stays `unavailable`. A non-IPFS download error is not fetched.
- Search: an unnamed result is resolved the same way; one without metadata is `none`. At most eight profiles are read at once.
- Index: finds recovered and unverified names regardless of case or accents, applies filters and sort order, excludes DReps the gateway can name, keeps the last good index when a refresh fails, keeps a recovered name while its document cannot be read, drops it when the on-chain hash changes, and leaves the visitors' document cache alone.
- Search paging: index matches come first, and offsets and totals stay correct on the page that spans both lists and on later pages.
- Warning: one of one and two of two unnamed rows do not trigger it; three of three do.
