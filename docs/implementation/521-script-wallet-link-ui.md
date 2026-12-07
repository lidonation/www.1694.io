# Linking a script address with a transaction, and the Plutus scripts queue (#521)

Implemented for review, not deployed. Source: [work item 521](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/521), [spec 17](../specs/ui-ux/17-entities.md) sections 8.2 (steps 4 and 5) and 8.4, and [spec 18](../specs/ui-ux/18-review.md) section 5.4. Read against the Penpot boards `Link a wallet: script address…`, `transaction found`, `linked by transaction`, `transaction refused` and `Plutus script, review by a person` (file `567e025f…`, page `335512cc…`), and the `Review: Plutus scripts…` boards of `1694.io — 32 Review (optimized)` (page `11b3c7dd…`). The API is #520's; the review layout is #615's.

## What a manager gets

On **Linked wallets**, every script return address continues to its own transaction (a key address still signs a message):

1. **Cost first** (`POST …/wallet-links/transaction/cost`, writes nothing): the badge "Transaction · network fee", the network, the fee ("about ₳ 0.2"), the refundable ₳ 2 deposit only when the reward account is not registered, "1694.io charges nothing", and **What readers will see**. A Plutus or not-yet-seen script also says a person reads the script first. Nothing is issued until **Issue the challenge**.
2. **What to include** (`POST …/transaction/challenge`): the four kinds of transaction accepted, the label `1694` metadata as JSON text with **Copy metadata** (never translated), the block window, "Expires `<date>` (7 days after it was issued)" with the time left, "1694.io shows what to include and does not build, sign or submit it.", What readers will see, and "Watching the chain…".
3. **Transaction found**: three steps (found in a block; authorised by the return address; deep enough), the depth as "`<n>` of 432 blocks", and the transaction hash.
4. **Wallet linked**: the public row with "On-chain transaction · Proved `<date>`".
5. **That transaction does not prove control**: Proof failed with one sentence per refusal code saying why and what to do, the reviewer's words as written for a refused Plutus script, and **Start again** (which asks for the cost again).
6. **A person at Lido Nation will review this**: for a Plutus script once its transaction is deep enough. No link is published until a reviewer decides.

The dialog follows the challenge by reading the manager's own links again every 30 seconds while it is open (the checker runs every two minutes). Closing it keeps the challenge ("The challenge stays open until it expires. Continue from its Proof pending row."). **Continue** on that row opens the same metadata and its remaining time again from the row itself, with no new request. A refused row's **Start again** and an old link's **Prove again** begin with the cost.

**The page never asks a wallet for a transaction.** The dialog, the tab and the request client do not import the wallet API; a test reads their sources for `signTx`, `submitTx` and `getWalletApi`, and the component tests fail if a stubbed wallet's `signTx`, `submitTx` or `signData` is called.

A link proved by a transaction now reads "On-chain transaction" on the tab, as it already did on the public profile.

## What a reviewer gets

**Plutus scripts** in the review area, English only, in the eight states of spec 18 section 5: the list (Entity, Action, Return address, Sent, State; oldest first, at most 100 as the API answers), loading, nothing waiting, could not load, one open, no reason given, decided, and could not save. One item reads:

- **The action**: title, `gov_action1…` id, the deposit return address with "A script address: no key can sign a message for it."
- **The transaction**: its hash, "block `<n>` · position `<i>` · `<time>` UTC", and the label `1694` metadata.
- **The script**: hash, Plutus version and size, the CBOR as on chain in a scrollable, focusable block, and **View the script on the explorer ↗**.
- **What to check**: the three lines of section 5.4.

The decision is **Publish the link** or **Refuse** (a reason the manager reads). **What this writes** shows the exact Record entry (`plutus_link_published`, By The entity) or "Nothing. A refused link is never public.", and the manager's words from the API's English copy. Its count is in the column and in the menu's total.

## Decisions

The question window closed unanswered, so the stated defaults were used.

1. **Stacked on !947 (#520) and !948 (#615)**, merged into this branch. Merge this MR after both.
2. **Every script address** (native, Plutus, not yet seen) takes the transaction route, as #520's API allows; the Plutus board is the state after its transaction is deep enough. The chooser's method lines are unchanged.
3. **Languages**: the manager's dialogs have draft copy in all six languages (`entityWalletTransaction`); the reviewer's queue is English only (spec 18 decision 13). The five "not available yet" strings left all six catalogs.
4. **Progress** is read every 30 seconds while a transaction dialog is open; nothing is read for it otherwise.
5. **Plutus count**: shown in the column and the menu total now that #520 counts it.
6. **Board details followed by the API rather than the drawing**: the metadata is shown as the JSON the transaction must carry (the boards draw an older text form); the transaction is shown with its block and position in the block (the API's `index`), not `#0`; the manager's words are the API's (`link_published`, `link_refused`), not the boards' longer sentences; the no-reason board's Record note was the dispute's sentence and reads "Nothing. A refused link is never public."; the board's "the plutus scripts" is written "the Plutus scripts".
7. **A decided item's address** (the API answers 404 once an item leaves the queue) shows "This script is no longer waiting" with Back to the queue to a reviewer, not the site's not-found page. Only an allow-listed reviewer reaches an item; everyone else still gets the not-found page before any reviewer part is drawn.
8. **"Sent"** in the list and the item is when the transaction was found.

## Known gaps

- Penpot's renderer did not finish on the 45,000-object wallet page in this session, so the boards were read through the API (text, order and states), not compared as images.
- Not checked here: spoken screen-reader output, Safari and Firefox, a real script transaction on Preview (#524).
