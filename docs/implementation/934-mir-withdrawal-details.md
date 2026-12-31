# The details of every MIR withdrawal (#934)

[`mir-withdrawals-2026-12-31.json`](../../backend/src/treasury-matches/data/mir-withdrawals-2026-12-31.json) holds what the chain says about the 22 entries of the [spec](../specs/922-treasury-before-governance.md). It was read on 31 December 2026 from the public [Koios](https://api.koios.rest) API. The migration of #935 turns it into [the group of MIR withdrawals](../specs/922-treasury-before-governance.md#how-the-group-is-stored).

Purposes are not in the file. They are in [the record of #923](923-early-treasury-purposes.md), under the same IDs.

**Still needed from a person:** repeat three withdrawals (see below), and find a public source for the holder of each key.

## Repeat the work

From `backend/`, with no database and no key:

```sh
node --require ts-node/register scripts/collect-mir-withdrawals.ts --check mir-treasury-242-round mir-treasury-409-transfer mir-reserves-271-round
```

It reads those withdrawals from Koios again and compares every field of them with the file. It also fails when a withdrawal is in only one of the two. Without IDs it checks all 22 in about four minutes and 1,300 requests. Koios has a limit on requests without a key: on 31 December 2026 it refused more after about 5,000, with "Exceeded Tier Limit". Then try again the next day. `--write <date>` makes a new file and never replaces one.

The script stops when:

- a transaction's certificates do not add up to the rows that Koios lists for it,
- a paid amount differs from the certificate it came from, or has none,
- an unpaid row has no known reason, or
- a transaction has fewer than five genesis key signatures, or one by a key that is not known.

## Results

Amounts are in ada. The full figures, with the smallest, middle and largest payment, are in the file.

| Entry | Date (UTC) | Transactions | Certified | Paid | Recipients |
| --- | --- | --- | --- | --- | --- |
| Reserves 208, round | 2020-07-30 to 2020-07-31 | 115 | 593,529,326.186446 | 593,529,326.186446 | 22,674 |
| Treasury 241, transfer | 2021-01-11 | 1 | 2,000,000 | 2,000,000 | 1 |
| Treasury 242, round | 2021-01-17 | 9 | 109,988.946315 | 109,978.061527 | 1,600 |
| Treasury 247, round | 2021-02-11 | 1 | 1,531.956174 | 1,531.956174 | 39 |
| Reserves 271, round | 2021-06-10 | 2 | 1,238,432.822150 | 1,238,432.822150 | 64 |
| Treasury 278, round | 2021-07-15 | 112 | 106,585.051833 | 106,584.854211 | 22,385 |
| Treasury 278, transfer | 2021-07-15 | 1 | 5,368,552 | 5,368,552 | 1 |
| Reserves 285, round | 2021-08-19 to 2021-08-20 | 322 | 139,845.750373 | 32,851.678092 | 32,085 |
| Reserves 297, test | 2021-10-19 | 1 | 600 | 600 | 6 |
| Reserves 298, transfer | 2021-10-23 | 1 | 318,199,980 | 318,199,980 | 6 |
| Treasury 298, round | 2021-10-23 | 158 | 106,371.219236 | 106,251.709648 | 31,422 |
| Treasury 300, round | 2021-11-04 | 219 | 262,056.760507 | 262,046.560344 | 43,761 |
| Treasury 320, transfer | 2022-02-10 | 1 | 7,619,047 | 7,619,047 | 1 |
| Treasury 322, round | 2022-02-21 | 37 | 1,139,623.841503 | 1,139,606.940782 | 7,229 |
| Treasury 341, round | 2022-05-26 | 34 | 4,275,640.766855 | 4,275,631.553792 | 6,733 |
| Treasury 341, transfer | 2022-05-26 | 1 | 28,641,975.308642 | 28,641,975.308642 | 1 |
| Treasury 374, round | 2022-11-08 | 43 | 5,530,456.602645 | 5,530,456.602645 | 8,420 |
| Treasury 374, transfer | 2022-11-08 | 1 | 33,901,607.403799 | 33,901,607.403799 | 1 |
| Treasury 409, transfer | 2023-05-02 | 1 | 8,931,404.863383 | 8,931,404.863383 | 1 |
| Treasury 441, transfer | 2023-10-09 | 1 | 50,000,000 | 50,000,000 | 1 |
| Treasury 471, transfer | 2024-03-06 | 1 | 52,140,000 | 52,140,000 | 1 |
| Treasury 495, transfer | 2024-07-03 | 1 | 102,140,000 | 102,140,000 | 1 |

The 17 treasury entries add up to 302,274,674.814947 ada in 121,598 payments, and the nine transfers to 290,742,586.575824. Both are the figures in the ticket.

## Why certified and paid differ

- **The address was deregistered.** 102 treasury payments, 166.905945 ada in all, in epochs 242, 278, 298, 300, 322 and 341. For each of them, the last registration change of the address up to that epoch was a deregistration.
- **A later certificate replaced the first.** In epoch 285, 32,083 of the 32,085 addresses were certified twice, with different amounts. The ledger paid the later one, for every address. So 161 of the 322 transactions paid nothing. They are listed with a paid amount of zero.

## How to read the file

- **Epoch**: the one of the transactions. The money could be spent from `spendableEpoch`, the next one.
- **Certificates**: each transaction has one certificate, which names up to 200 addresses. The 121,700 "certified rows" in the tickets are addresses in certificates, not certificates.
- **Shared transaction**: `67b355dc…` in epoch 278 is in two entries. `alsoIn` names the other one, and each has its own part of the amounts. Its one certificate shows in both.
- **Median**: the middle payment. Of an even number, it is the mean of the middle two, rounded down.
- **Balance**: `before` is what the pot held when the epoch opened, and `after` when the next one did. A pot changes only between epochs, when it also gets its income and makes its other payments. So the difference is not the amount paid, and two entries of one epoch have the same balances.
- **Epoch 208 has no balance before.** Koios starts at epoch 209, so the page shows "Not on record".
- **Notes**: the metadata of the transactions, as JSON, with the number of transactions that have it.
- **Wallets**: only for the nine transfers and October 2021. The reserves of epochs 208 and 271 also have payments of a million ada or more. Their wallets are left out, because they can belong to private people (R12).

## Who signed

Every transaction has the signatures of at least five of the seven genesis keys. In epoch 374 there were five, without `2075a095…` and `268cfc0b…`. In all others there were seven.

The [Shelley genesis file](https://book.world.dev.cardano.org/environments/mainnet/shelley-genesis.json) gives each genesis key a delegate key, which signs for it. By epoch 363 those same two keys had new delegates: `7f043fe5…` and `98599cbf…` alone signed the proposal that both made for the Vasil upgrade ([`3abda97c…`](https://adastat.net/transactions/3abda97c78c71e8a21473529aca94d78d364dfa1a866ef8245885e18085b4e4c)). Which of the two signs for which key was not found. It makes no difference here, because they always signed together.

**No holder is recorded.** `holder` is empty for all seven keys. No source that we found says which key belonged to whom. What is known:

- Input Output held three keys, the Cardano Foundation two and EMURGO two ([investigation report](https://www.adaredemptiontransparency.com/investigative-report.pdf), page 20).
- The report says that Input Output used all seven for a time. It says that the Foundation took its two keys back in July 2022, and that Input Output then voted with five, its own and EMURGO's.
- On the chain, `2075a095…` and `268cfc0b…` are the two that were used apart from the other five from September 2022. cardano.org lists [two proposals for Vasil](https://cardano.org/hardforks/), one from each side.

So these two are very likely the Foundation's. That is our conclusion, not a statement by a source, and a reviewer has to decide whether it is enough. Nothing separates Input Output's three keys from EMURGO's two.
