# Entity ownership band (#511)

## Locked contract and scope

Target: `release/2.0.0`. Sources: #511 and linked #504, #508, #280,
#512, #515, #517, #523; spec 17 sections 4, 6.3, 7.3; spec 04;
AGENTS.md, CLAUDE.md, CONTRIBUTING.md, frontend README, release stack decisions,
`docs/entity-claims-api.md`, and the issue's native Penpot boards (28 Entities).
The checkout has no .spec or .claude constitution/spec files. Current tracked
spec 17 is authoritative. GitNexus does not index the affected new symbols;
manual caller/diff inspection supplements its unknown result.

R1: Reuse OwnershipBand for visitor unclaimed/pending/claimed conditions.
R2: Checking, not-manager, manager, unavailable with retry; only a fresh server
manager answer grants owner actions and four navigation links.
R3: Own submitted/in-review/approved/declined states, dates, email and verbatim
reason stay private; approval gives owner actions, decline offers claim/dispute.
R4: Profile and Record share the band; /edit and /wallets show the public profile
for non-managers and never mount owner children without authorization.
R5: Sign-out, session end, account switch and retry immediately revoke cached
access; stale responses never grant another identity access.
R6: State changes are announced, links/buttons remain named and keyboard usable.

The API is GET /entities/:slug/me, cookie credentials, no-store. Only `manager`
with an approved own claim can grant management. Invalid/inconsistent responses
fail closed. Public claimed status may suppress a visitor prompt but never grants
access. Query keys include slug, session generation and account identity; private
data is not persisted. No claim data is copied into public profile queries.

Claim, edit-details and wallet workflows remain #512/#515/#517. Owner URLs render
the safe profile until those workflows land; EntityOwnerAccess is their gate.
No API/schema/database changes or new dependencies. Full translations/community
review remain #523; source English uses the existing locale fallback.
