# Transaction confirmation (#820)

Every transaction sent from the site ends on `/[locale]/transactions/[hash]`. A tracker follows people who leave the page.

## Status read

`GET /misc/tx/:hash/status` is public, uncached and `no-store`.

- `{ state: 'not_found' }` only when the gateway answers 404.
- `{ state: 'on_chain', block: { hash, height, time }, confirmations }`, where `confirmations = tip height - block height + 1`.
- 503 for anything else, and 400 for a hash that is not 64 lowercase hex characters.

The read passes `live` to `getTransaction`, because the day-long `/txs/` cache would hide a rollback. Nothing is stored in the app database. `/misc/tx/:hash/exists` stays for profile updates.

## States

| State         | When                                                                      |
| ------------- | ------------------------------------------------------------------------- |
| Waiting       | not in a block                                                            |
| In a block    | 1 to 19 confirmations                                                     |
| Settled       | 20 confirmations (`SETTLED_CONFIRMATIONS`); polling stops                 |
| Taking longer | not found for 5 minutes; checking continues every 30 seconds              |
| Not accepted  | the fee service says rejected or expired, and the chain answers not found |
| Cannot check  | the last read failed; the last known count stays                          |

20 is a product threshold, not finality, so no copy says a transaction is irreversible. A rollback goes back to Waiting and restarts the 5 minutes.

Only transactions with a fee record can be Not accepted. Wallet-sent ones (delegation, registration, retirement, profile updates, rationales) stay in their flow when the wallet or node refuses them, and are never called refused because the chain is silent.

## Receipts

`frontend/src/lib/transactions/receipts.ts` keeps what was signed in local storage: 50 receipts, 30 days, per network. Anyone else with the link sees chain facts only. A sealed survey answer is not written to the receipt at all.

`saveReceipt` and the route change go through `useOpenTransaction`. A flow calls it when a transaction is sent or its outcome is unknown, never after a declined signature.

## Poller and tracker

`useTransactionViews` holds one query per hash, shared by every view. The tracker is mounted in `AppShell` and loads its code only when there is something to follow. It also runs each transaction's follow-up once (`effects.ts`): clearing a landed vote from the ballot, refreshing delegation, retiring a published profile draft, for which it keeps asking the DRep index for about 7 minutes.

The tracker is sticky, not fixed, so at the end of a page it rests below the footer. It stays above the ballot dock through `--ballot-dock-height`.

## Batches

A batch is one receipt with several transactions. The headline follows the least advanced one that can still land; lost ones are named beside it. A vote transaction that spends the change of an earlier one is `held` until that one is in a block. The sending tab gives it up (`dropped`) 5 minutes after the batch was sent, when it has expired, and never sends it later. If that tab closed, every view shows it as dropped a minute after that.

## Adding a flow

1. Add a `kind` to the subject union in `receipts.ts`.
2. Add its `title.*` to `transactionTracker` and its `chip.*` to `transactionPage`, in all six catalogs.
3. Add its rows in `ReceiptPanel.tsx`, its next steps in `useNextSteps.ts` and any follow-up in `effects.ts`.
4. Call `useOpenTransaction` where the transaction is sent.

## Test cases

- Backend: 1 confirmation in the tip block, 20 after 19 more, 404 is not found, a timeout, throttle or malformed answer is 503, the read bypasses the cache.
- `src/tests/transactions`: the state table, rollback, outage, one request for two views, receipts across reloads and blocked storage, the public view without any "your" wording, batches, explorer preferences, the tracker's single farewell and its follow-ups.
- Each flow: a sent transaction opens the page and a declined signature does not.
- `cypress/e2e/Surveys/confirmation.cy.ts`: answer a poll, leave, reload, follow the tracker back and settle; reflow and axe at four widths in both themes.
