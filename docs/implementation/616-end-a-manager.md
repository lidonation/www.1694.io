# End a manager, and the Entities look-up (#616)

Target: `release/2.0.0`. Sources: #616 and linked #612, #613, #617, #618, #620;
spec 18 sections 6, 6.3, 7, 8, 11 and decisions 12, 15, 17; AGENTS.md,
CLAUDE.md, `docs/entity-claims-api.md`. GitNexus does not index the entity
claims code yet; callers were checked by hand.

- R1 An approved claim can end: `ended` with when, by whom and a removal's reason (migration `1796424600000-EntityClaimEnded`).
- R2 A reviewer removes a manager with a reason (422 without); Record `manager_removed`; messages to the removed manager and each other manager; audit row.
- R3 A manager stops managing; Record `manager_stopped`; each other manager is told.
- R4 The last manager: `last_manager_removed` / `last_manager_stopped`, Not claimed, links stay, donor names go, waiting changes declined, anyone may claim.
- R5 An ended manager gets 404 from Edit details and Linked wallets at once.
- R6 An ended manager may claim again; claims waiting stay in the queue.
- R7 Remove and leave answer 404 to a non-reviewer or non-manager.
- R8 `/me`: managers, another claim's date, a second manager, `no_longer_manager`.
- R9 `GET /entity-review/entities` and `/entity-review/entities/:slug`.
- R10 The look-up answers 404 off the list and lists ended links with their reasons.
- R11 Revoking a link tells each manager (`link_revoked`).

Decisions taken unattended: waiting changes are declined when the last manager
goes (spec 18 section 6.3); the look-up's Waiting counts claims and changes, and
#617 adds ties; the last manager who stops is told (spec 18 section 8); a
manager who stopped reads `/me` as any other account; the profile page reads
`no_longer_manager` as a visitor until #620 draws its band.

## Verification

```sh
cd backend
ENTITIES_TEST_DATABASE_URL=postgres://… pnpm test:e2e test/entity-managers.e2e-spec.ts
QUOTA_TEST_DB_URL=postgres://… DONOR_NAMES_TEST_REDIS_URL=redis://… pnpm vitest run src/entity-wallet-links/entity-wallet-links.http.spec.ts
```

`test/entity-managers.e2e-spec.ts` builds its own schema with the donor-name,
claims, details, wallet-link and messages migrations; the Record and the review
audit are append-only, so each test reads only the rows written after its own
start.
