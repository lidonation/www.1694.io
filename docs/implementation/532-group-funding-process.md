# Group page funding process (#532)

The group page (`/[locale]/cardano-mbos-groups/<slug>`, #531) gains an `h2`
**Funding process** between the relationships and Funding for own work. It is
built from the `process` and `correction` blocks of `GET /funding-groups/:slug`
(#527). The page passes a single, well-formed `?cycle=` from the address to the
API, so the backend decides the default cycle and any correction.

## What each case shows

| API `process.status` | Shown                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `published`          | Funding model title and explanation; **Funding cycle**: the cycle menu (`label · state`, newest first), the state badge and meaning, exact dates as `<time>` with their dated sources, and the ordered steps with on/off-chain markers; **How proposals are decided** (translated catalogue text where it exists, otherwise English marked `lang="en"`), the cycle's threshold and the "not the on-chain vote" note only for a DRep poll, and the record links; **View budget records** to `/cardano-governance-proposals?group=…&cycle=…` |
| `dates-unconfirmed`  | The model and mechanism, "Cycle dates are not yet confirmed" and "Current cycle unavailable — dates not confirmed." No menu, date line or totals. **View budget records** with `group` only                                                                                                                                                                                                                                                                                                                                                |
| `no-process`         | PRAGMA's panel: "PRAGMA does not receive, administer or deploy project funding. Amaru has its own funding record." and **Explore Amaru**, built from the sourced no-recipient role and the `related-project` relationship. No menu, figures, mandate or apply button. A team that only receives funding (recipient role confirmed) has no section at all                                                                                                                                                                                   |
| `read-failed`        | The rest of the page stays; the section offers Retry (`router.refresh`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

Choosing a cycle pushes `?cycle=<slug>` on the same group page; the menu shows
the choice while the new record loads. An unknown cycle (or any cycle on PRAGMA)
is removed from the address by replacement and a notice says what happened; the
notice stays until a valid cycle is chosen or reached with Back. Malformed or
repeated `cycle` values are corrected by `useMboUrl` with the existing notice.

A participation link is secondary and external, and appears only when the
cycle is **Open** and the catalogue has a destination. On 6 December 2026 both
curated destinations answered: Intersect's `https://hydra-voting.intersectmbo.org/`
("Intersect Hydra Voting") and the Builder DAO's Clarity member portal. No
cycle is open in the catalogue, so neither appears on the live site today.
There is no "Apply now".

## API additions

`process.participation` (published and dates-unconfirmed only) and each cycle's
`stale` and `pollThreshold` are read from the stored, already-validated catalogue
record. The browser schema rejects a selection, default or budget-record
address that leaves the group or its published cycles, so a wrong handoff is a
failed read rather than a link.

## Boundaries and decisions

- Cycle figures, the mandate card and the source comparison are #533. They
  render below the process for the API's `process.selectedCycle` only while the
  status is `published`, so they always describe the cycle the section shows
  and never a raw or corrected address.
- The group is fixed by the page; only the cycle menu of #376 is reused (the
  Intersect board draws no group menu on the detail page).
- The open, not-started and ongoing variants are exercised with fictional
  fixtures in component tests only; nothing is seeded.
- Translations in de, sw, vi, ja and zh are drafts; review belongs to #536.

## Verification

Backend, with disposable PostgreSQL: `pnpm test`, `pnpm test:e2e
test/group-detail.e2e-spec.ts`, `pnpm typecheck`, `pnpm lint`. Frontend:
`pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test`; then build with
`NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19478` and run `pnpm
test:mbo-directory`, which now also covers choosing an Intersect cycle and
following View budget records to the exact group and cycle, the keyboard menu
with Escape, the unknown-cycle notice, Amaru's unconfirmed dates and PRAGMA's
panel.
