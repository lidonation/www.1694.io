# Voting Center notice delivery

[Spec 23 §4](ui-ux/23-voting-center-moderation-notices-checklist-export.md) defines the recipients, copy, and dedupe keys. The handlers persist to the existing `notification` table; the bell merges this inbox with existing legacy notifications. There is no email path. A Voting Center inbox belongs to one verified governance role and credential from the session cookie, not to the connected wallet's claimed role or any request parameter. Reply previews require the current delegation to still match the author.

## Live producer

The fee status check emits `SponsoredTxConfirmed` when the gateway confirms a pending or submitted transaction. The state transition, count of confirmed sponsored transactions (including this one) for the same role and credential, and notice write share a transaction and the existing sponsorship advisory lock. Self-pay and replayed status checks cannot add a notice. When the gateway returns a fee, the paid fee is shown as an estimate, not guaranteed pricing. The gateway's transaction lookup has no epoch, so this notice shows its block time without an epoch. This is status-driven, not a new polling job. It does not backfill notices for already confirmed transactions.

## Producer contract for the remaining notices

Call `VotingCenterNotices.accept` with trusted event facts. Feed it in source order, including rollback, and use the same transaction for local app-owned producers. Do not fetch a recipient's current delegation to infer their delegation at a past vote. Supply the actual counted response ID from the ledger view; unread rollbacks match by that ID or by vote transaction and action. The service is not an ingestion API. Never expose `accept` or `rollback` to a browser. Do not re-feed invalidated events after a rollback.

- Indexing and the final-epoch reminder are produced by [governance action notices](governance-action-notices.md), from the gateway's open actions and the registry of verified recipients in `notification_recipient`; it also adds a final-day reminder and tells delegators once an action's Stakeholder survey can be answered.
- Vote delivery needs vote transaction/block identity, delegation and counted responses as of the vote slot, and upstream rollback delivery. The legacy hourly implementation is unchanged and is not an authoritative producer on the release branch.
- Reply delivery needs the maintained CIP-179 response reader to restrict previews to current delegators who answered. This producer must also hide or remove persisted previews when a reply is removed before enabling it.
- Moderation needs the report/hide and appeal producers and their real IDs from #586; the release quota tables have no moderation outcomes.

The legacy numeric-ID inbox cannot access namespaced governance rows. Keyed rows are not purged by the legacy hourly 90-day deletion; removing a dedupe key on a timer would allow old replay to recreate a notice. A future producer with durable checkpoints can specify safe retention for event receipts and add inbox pagination before enabling high-volume delivery. Until then the inbox returns the newest 100 notices (`INBOX_LIMIT`), unread first.
