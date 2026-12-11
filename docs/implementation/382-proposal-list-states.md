# Proposal list states (#382)

Target: `release/2.0.0`. Spec: `docs/specs/ui-ux/09-budget-proposals.md`, sections 6.4, 6.5 and 13. Penpot file `567e025f-9099-812e-8008-f346ae1e37b3`, page `63991c06-1433-5ee7-8328-a4302f4af798`, inspected at revision 3303. Board text/structure inspected; pixel parity is not claimed.

## Requirements

| ID | Contract | Retained evidence |
| --- | --- | --- |
| R1 | First-load group, four summary and twelve card placeholders; toolbar present | `ProposalListStates.test.tsx` |
| R2 | Retain only same-discovery page data; busy pager; focus and announce new page; Back preserves page | `ProposalListStates.test.tsx`, `states.cy.ts`, `proposalToolbar.cy.ts` |
| R3 | Zero-match count; named search/filters; clear discovery only; preserve summary | `ProposalListStates.test.tsx`, `proposalToolbarServer.test.tsx` |
| R4 | Recover list failure without losing group/summary; failed summary shows four unavailable figures with list usable | `ProposalListStates.test.tsx`, `states.cy.ts` |
| R5 | Only an open cycle with API stale true warns; source and newest record date; no browser age threshold | `ProposalListStates.test.tsx` |
| R6 | Open cycle with no imported records explains this separately from no matches | `ProposalListStates.test.tsx` |
| R7 | Preserve snapshot metadata; pending group copy replaces final-snapshot assertion; imported polls hide shares/bars | `fundingCycleSnapshot.test.ts`, `ProposalListStates.test.tsx`, `ConnectedProposalCard.test.tsx` |
| R8 | Open badge, four open-cycle cards, polls; no mandate card even when metadata supplies one | `ProposalListStates.test.tsx` |

## Decisions

- The ticket's explicit independent-source rule takes precedence over its source-unavailable board's blanket summary masking. Successful summaries survive list errors; failed summaries show unavailable figures and never cached numbers.
- All new copy is in English message files; translation belongs to #389.
- A stale warning uses the API's `readAt` and the selected cycle's source labels. It does not derive staleness from time.
- An explicit null cycle snapshot suppresses imported poll shares. An absent imported poll never becomes a fabricated zero-response poll.
- Retention applies only to page-only edits; changed scope, search, filters or sort cannot borrow old cards. Never canonicalize a pending page using a retained previous page.
- Focus waits for the URL acknowledgement, the browser list request (not a provisional server seed) and the pager's focus restoration, then targets the first new card's View proposal link. Modified/middle clicks retain native anchors.
- The shared StatePanel, Alert and Skeleton components are reused. The merged #381 mandate card is preserved and hidden on open cycles.

## Verification method

From `frontend`, use Node 26.13.1 and pnpm 12.21.0:

```sh
pnpm install --frozen-lockfile
pnpm format
pnpm lint
pnpm typecheck
pnpm test --maxWorkers=2
NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:23770 NEXT_PUBLIC_NETWORK_ID=0 NEXT_PUBLIC_NETWORK_MODE=preview pnpm build
pnpm test:proposal-toolbar
```

The browser harness runs an isolated loopback source, production build and 13 Cypress checks, including 503/retry in both themes and delayed-page focus. It does not contact Preview or mainnet. Axe covers first load, no matches, failure, stale, no records, snapshot pending and open-cycle states in both themes in jsdom, with contrast disabled there because jsdom has no layout. Browser recovery and responsive toolbar checks include real layout/contrast. Native screen-reader and real-wallet acceptance remain #390; no wallet transaction is involved here.

The shared graph service cannot analyze this isolated local checkout and has old route paths. Impact was attempted for every changed existing symbol; local import/caller searches and full diff inspection supplement its limited results. Review scope includes application code, tests, harness, messages and this note.

Routine release deployment jobs (`app-preview`, `production`) and translation capture are manual and untouched; there is no feature-specific env, migration or deployment step. Remote CI is not monitored or manually triggered.
