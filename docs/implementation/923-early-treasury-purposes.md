# What each early treasury payment was for (#923)

This is the evidence behind [`early-treasury-purposes-2026-12-31.json`](../../backend/src/treasury-matches/data/early-treasury-purposes-2026-12-31.json), which #924 loads as labels. It covers the 22 entries of the [spec](../specs/922-treasury-before-governance.md). Everything was read on 31 December 2026.

**No person has checked it yet.** `checkedBy` and `checkedAt` are empty in every entry. A label counts as confirmed only when a reviewer has filled them in: `sourced` means that a source was found, not that the label is confirmed. Before #924 is merged, a reviewer can fill them in here, and must then update the file's hash in `payment-labels.contract.spec.ts`. After that, use a new file, as in [the label table](../specs/922-treasury-before-governance.md#the-label-table).

`openQuestion` is a note for the reviewer and can hold a guess. It is not stored in the label table (#924), and the API must never send it (R11 of the spec).

## Result

- **All nine large transfers went to Project Catalyst.** The fund is known for six of them.
- **Seven of the eight small rounds were Catalyst voter rewards.** The round of 39 payments in February 2021 stays open.
- **Reserves:** July 2020 was the Incentivized Testnet, August 2021 was Fund 5 voter rewards, and epoch 297 was a test. June 2021 stays open. October 2021 has the report link and no purpose of ours.

| Entry | Purpose | Main source |
| --- | --- | --- |
| Transfer 241 | Project Catalyst, one third of it for Fund 2 | Eleven payments five days later, worth Fund 2's published total |
| Transfer 278 | Project Catalyst, fund open | The wallet, see below |
| Transfer 320 | Project Catalyst, fund open | Note `proposal-rewards-seed-fund` |
| Transfer 341 | Project Catalyst Fund 8 | Note `seed-fund8` |
| Transfer 374 | Project Catalyst Fund 9 | Note `seed-fund9` |
| Transfer 409 | Project Catalyst, fund open | Note `seed-catalyst-fund` |
| Transfer 441 | Project Catalyst Fund 10 | Fund budget, and payments to Catalyst's published wallets |
| Transfer 471 | Project Catalyst Fund 11 and running costs | Fund budget, the Fund 10 operations proposal, and the published wallet |
| Transfer 495 | Project Catalyst Funds 12 and 13 and running costs | The same, for two funds |
| Round 242 | Fund 2 voter rewards | Catalyst's announcement of 7 January 2021, and a forum post of 20 February 2021 |
| Round 247 | Open | No source |
| Round 278 | Fund 4 voter rewards | Catalyst's announcement of the same day |
| Round 298 | Fund 5 voter rewards that were missed | Note `rewards-fund5-missed` |
| Round 300 | Fund 6 voter rewards | Note `rewards-fund6` |
| Round 322 | Fund 7 voter rewards | Note `rewards-fund7` |
| Round 341 | Fund 8 voter rewards | Note `voting-rewards-fund8` |
| Round 374 | Fund 9 voter rewards | Catalyst's announcement of the same day |
| Reserves 208 | Incentivized Testnet rewards | IOHK's post of 4 August 2020 |
| Reserves 271 | Open | No source |
| Reserves 285 | Fund 5 voter rewards | Catalyst's announcement, and cardano-ledger issue 2506 |
| Reserves 297 | Test | The investigation report, page 66 |
| Reserves 298 | Report link only | The investigation report |

Fund 3 voter rewards are not in the list. Catalyst sent them as ordinary transactions on 13 April 2021.

The weakest sourced entries are round 242 and transfer 278. Nothing but the wallet ties transfer 278 to Catalyst: its note says nothing about a purpose.

For round 242, no source names the payments. The announcement says that rewards would come "later this month" to registered stake keys. It was the only round of that month. A reviewer who does not accept the evidence for either entry should set it back to open.

## Who controlled the two wallets

Project Catalyst used both. No source names their holder. Catalyst [publishes](https://docs.projectcatalyst.io/previous-funds/fund14-docs/fund-basics/project-catalyst-terms-and-conditions/legal-and-treasury-details) one custody wallet for Funds 2 to 9 and one for each later fund. They belong to the Catalyst Foundation Company, with IOG as administrator, and were first used in December 2024.

- **`stake1uypy…wvq5ex`** (epochs 241 to 409) sent its last 12.4 million ada on 11 September 2023 ([`40b1c284…`](https://adastat.net/transactions/40b1c2849516b88f38b3913727535d55ce33a096bb08255c408a0ef1f31ba3f8)) to a wallet that later passed 5,364,406 ada on ([`f139b023…`](https://adastat.net/transactions/f139b0239d43b1bf1734d3be569e4dd920049a6ecd4639e7e6c1cf4bb16319ea)). That amount reached the published Fund 2 to 9 wallet on 23 December 2024 ([`2476961b…`](https://adastat.net/transactions/2476961becb5e87b462e4caebdfda19a00724cf52610af9ed9f45a2927f89b0c)).
- **`stake1uxv9…n9x52u`** (epochs 441 to 495) paid the published Funding Wallet from 16 October 2023 ([`57089a27…`](https://adastat.net/transactions/57089a2760ed7cdac3020d84aef539792d6be0a328b819d82ef8c0f0dc4c508d)). Its last 13,742,083 ada reached the published Fund 10 wallet ([`435060ab…`](https://adastat.net/transactions/435060ab4d3ebef6a04e8bc85e6d26da1378cf2775f1417c1f06f2f5f680e630), then [`59de5e35…`](https://adastat.net/transactions/59de5e3584f3e53ed8742edf877cba21faee2ac405eb1ffa9bfb7da0c0a256cc)).
- The transfer of epoch 471 was moved whole on 11 March 2024 ([`65eb0c7a…`](https://adastat.net/transactions/65eb0c7a8bac988d6c7ae825c0c3269a32ae7ecc9c2435c381f0d2ef48ec7363)) to a wallet whose remainder, 15,518,361 ada, reached the published Fund 11 wallet on 23 December 2024 ([`55c63458…`](https://adastat.net/transactions/55c634589a0d8f9fe82a97d984e43b8ea7c380949b60750794e933ef2cdae53e)).
- The transfer of epoch 495 was split on 9 July 2024: 50 million ada each ([`7931ffb2…`](https://adastat.net/transactions/7931ffb22e0cadd9ad72541da79a9a97b9b42be47a13b27e10de1402accb532b), [`6b8cf522…`](https://adastat.net/transactions/6b8cf522fd97792bbe0cb03a1c057ac41c5e26338a31515c2c022cb0bee9f2a2)) to two wallets, and 2,140,000 ada kept apart. On 23 December 2024 the published Fund 12 wallet received the 32,233,079 ada that was left of the first ([`95864aa2…`](https://adastat.net/transactions/95864aa2dc3e5b443d6018aef6085b37a08582e591b815f2493deba38667cad7)), and the published Fund 13 wallet received the second whole ([`7083198c…`](https://adastat.net/transactions/7083198c216f904ff331e8f1ab01f8ec50f1e1f6f711fccd3d383489eea5b1a3)).

## Fund sizes against transfers

| Transfer | ada | Compared with |
| --- | --- | --- |
| 241 | 2,000,000 | Fund 2 paid 668,570.60 ada, 200,571 USD at 0.30. Catalyst publishes 200,732 USD, 161 USD more. The rest of the transfer is not Fund 2 |
| 278 | 5,368,552 | No match found |
| 320 | 7,619,047 | Exactly 8,000,000 USD at 1.05. That would fit Fund 7, whose results came out the same day, but no source says so |
| 341 | 28,641,975 | 13,920,000 USD at 0.486. That is 87% of 16 million USD; we read the other 13% as incentives such as voter rewards, but have no source for that split. Catalyst publishes 12,799,901 USD for funded projects |
| 374 | 33,901,607 | 13,920,000 USD at 0.4106, the same 87%. Catalyst publishes 12,799,696 USD |
| 409 | 8,931,405 | 3,476,996 USD at the rate in the note, 0.3893. No match found |
| 441 | 50,000,000 | Fund 10's budget |
| 471 | 52,140,000 | Fund 11's 50,000,000 and 2,140,000 for running it |
| 495 | 102,140,000 | 50,000,000 each for Funds 12 and 13, and 2,140,000 for running costs |

Except for 409, whose note gives its rate, the exchange rates here are ones we worked out, not published ones. They show that the figures fit, and confirm nothing alone.

## Notes in the transactions

All certificates were submitted from two addresses, which are the inputs of the certificate transactions linked in the data file, so listing those addresses' transactions on Koios finds every one. The result has 121,700 treasury certificates, the number our db-sync holds.

- Epochs 241, 242, 247, 441, 471, 495 and 208: no note.
- Epochs 271, 278 and 285: `github.com/input-output-hk/cardano-ledger-specs/pull/2010`. That pull request is a test example for delegation and says nothing about a purpose.
- Epoch 374: all 44 transactions say `seed-fund9`, also those of the voter rewards.

In epoch 285 almost every address was certified twice. Under the rules of that time the second certificate replaced the first. The first amounts are the ones paid again in October 2021 as `rewards-fund5-missed`.

## Still open

- **Round 247:** 39 payments, 1,531.96 ada in all. None of the addresses was in round 242.
- **Reserves 271:** 64 payments on 10 June 2021. One is 98% of the 1.24 million ada. Its address is not recorded here, because it may belong to a private person.
- **Funds of transfers 278, 320 and 409.**

Searched without a result: Catalyst's Telegram channel from 2020 to 2024, the Cardano forum, the IOHK blog and general web search. The Catalyst newsletters of that time no longer open.
