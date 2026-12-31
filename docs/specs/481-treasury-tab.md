# Treasury analytics tab (#481)

Implements the Treasury tab against the #477 endpoint in the #479 frame and the #480 chart cards. Base and target are `release/2.0.0`.

## Sources and scope

- [Ticket #481](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/481), all notes and linked #477, #479, #480, #272, #490, #483 and #484.
- Analytics spec at commit `21468378c6044004ec19aa9c623751dd3ee9e072`, sections 2–5, 9–12 and 15. Design generator/read-back from Penpot page 27 revision 3129, retained in the #272 handoff. No design source was modified.
- Root AGENTS/CLAUDE, CONTRIBUTING, frontend README, release stack decisions and existing analytics/chart patterns apply. The referenced `.claude` constitution/spec directory is absent from this checkout; the ticket's pinned specification is the implementation source.

## Contract and behavior

`getTreasuryAnalytics` reads one typed endpoint with epochs and an AbortSignal. Query cache identity includes the configured network and epochs, not the Charts/Tables choice. Default epochs are selected by the API. A 400 for a syntactically valid but future-first URL reads the default horizon so the existing frame can normalize the address. Errors otherwise remain errors.

The frame uses only freshness fields, not fabricated home-page metrics. Every source retains its independent status, record start, checkpoint and reasons. Missing endpoint balances or incomplete period totals are unavailable, never zero. Decimal lovelace stays as strings and BigInt until exact conversion to decimal ada; only plot geometry and bounded visual ratios use Number. A lovelace value that is not an integer string reads as unavailable rather than throwing, and a single-epoch limit counts as fully elapsed.

Nine cards cover balance, paired In/Out, enacted/running totals, lifecycle totals, the NCL, donations, reserves, deposits and groups. Running totals are stepped with independent axes. The lifecycle, NCL and group cards are identical in Charts and Tables. Nonzero certificate transfers and unpaid withdrawals are retained in tables. Payments before governance (`legacyTreasuryRewards`) are a second, striped series of "Out", in the chart and its table, when the period has any ([#922](922-treasury-before-governance.md#chart)). The API owns Conway/network eligibility and NCL applicability; the UI invents no limit.

Donation evidence shows transaction links through ExplorerLink, exact amounts, every recorded paying address, and the two kinds. No donor name is displayed. Mobile evidence uses the existing Table card view; semantic meters supplement the visual ratio bars. The six Treasury definitions and the deposits-not-treasury-money sentence remain visible.

## Verification

```sh
cd frontend
pnpm install --frozen-lockfile
pnpm test --maxWorkers=6
pnpm lint
pnpm typecheck
pnpm format
NEXT_PUBLIC_BASE_URL_API=http://localhost:8000 pnpm build
NEXT_PUBLIC_BASE_URL_API=http://localhost:8000 pnpm test:treasury-browser
```

The browser suite uses the production build and mocked endpoint responses. It covers 375, 768, 1280 and 1536 px in both themes, Charts and Tables, source isolation, explorer/group links, no document overflow, and axe serious/critical checks. The mainnet-shaped fixture deliberately includes amounts beyond Number's exact integer precision. It is not live chain-data or network-branding acceptance.

Live mainnet/Preview reconciliation and screen-reader testing remain #484 work; donor naming remains #490. No backend, infrastructure, deployment or CI policy changes are part of this ticket. Manual deployment and Weblate capture jobs remain untouched. English fallback follows the existing analytics-chart message pattern; reviewed translations are not claimed.
