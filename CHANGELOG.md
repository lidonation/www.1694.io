# 1694.io Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

As a minor extension, we also keep a semantic version for the `UNRELEASED`
changes.

## [UNRELEASED] — 2.0.0

### Added

- Manager-only Linked wallets tab (#517): seven states, method-safe action chooser, private attribution-review handoff, and withdrawal with a required public Record reason. Shared wallet rows, session-isolated private reads and six-locale draft copy; signing flows remain #518/#521.

- Donations table donor lines (#541): wallet-scoped names with proof context, stale confirmations, signed-in wallet badges, accessible copy and explicit unnameable deposits; responsive transaction/Paid from/whole-ada rows. Dialog entry links remain hidden until #542; translations follow in #545.

- Tallies read the Constitutional Committee directly from the gateway (#440): opt-in `COMMITTEE_GATEWAY` replaces the synced committee tables with the gateway's db-sync committee route per evaluation epoch, resolving rotated hot keys in every spelling, cached for closed epochs and unavailable rather than guessed when the gateway cannot answer.
