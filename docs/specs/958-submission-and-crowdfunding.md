# Submitting a governance action, and crowdfunding its deposit (#958)

A person can write a governance action on the site, host its document, submit it with their own deposit and follow it until the deposit is back. Later, a proposer can raise the deposit from backers instead. This spec sets the rules, words, addresses and boards. Tickets #959 to #979 build it.

The first action types are **info actions and treasury withdrawals**. Crowdfunding uses the Mesh contract and stays off on mainnet until the audit findings are fixed and rechecked (#978).

**Waiting for Lido Nation:** the points in [Decisions to confirm](#decisions-to-confirm).

## Starting point

Read from Koios on 1 January 2027. These numbers explain the rules. The code reads them from the chain each time (R1).

| Fact | Mainnet | Preview |
| --- | --- | --- |
| Deposit for a governance action | ₳100,000 | ₳1,000 |
| Deposit to register a stake address | ₳2 | ₳2 |
| Deposit to register a DRep | ₳500 | ₳500 |
| Action lifetime (`gov_action_lifetime`) | 6 epochs of 5 days | 30 epochs of 1 day |
| Largest transaction | 16,384 bytes | 16,384 bytes |
| Protocol version | 11 | 12 |

- **When a deposit comes back.** An action submitted in epoch N stops taking votes when epoch N + lifetime + 1 starts, if it was not enacted. Its deposit is paid out when the next epoch starts. On mainnet that is 8 epoch changes, so 35 to 40 days. All 63 expired mainnet actions in the newest 130 that have their deposit back took exactly this long. An enacted action returns its deposit no later than that.
- **Preview is ahead of mainnet.** It runs a newer protocol version, so a run that passes on Preview does not prove the same for mainnet.
- **All info actions look the same to a contract.** An info action has no content on chain. Its document is the only thing that tells two of them apart, and a contract cannot see that document.

## Open questions, answered

Each answer is the rule. The requirements and contract rules below follow from it.

| Question | Answer | Where |
| --- | --- | --- |
| Backers' risks | Backers read the eight texts of this spec before they sign a pledge, with real dates and amounts in them | R26, [What backers are told](#what-backers-are-told) |
| Document mismatch | Both pages warn and link both documents. The site does not offer the campaign's vote, and the proposer cannot start another campaign until a person has reviewed it. Refunds are not affected | R34, R35 |
| Who may create | On Preview, anyone who is signed in and has a checked document. On mainnet, only a proposer whom Lido Nation has approved, until the first campaign has been reviewed (#979) | R19 |
| Stake pool | One pool for each network, chosen by Lido Nation and shown before a pledge. Proposers cannot choose another | R20 |
| Staking rewards | They go to the Cardano treasury when the campaign is closed. Nobody earns anything by closing a campaign | C7, R38 |
| Withdrawing after the goal | Yes. A backer can withdraw at any time until the action is submitted, also above the goal | C4, R28 |
| Submitting after the deadline | No. After the deadline a campaign that was not submitted can only be refunded | C3, R31 |
| Last small pledge | A pledge below the contract's minimum is allowed only when it brings the campaign to its goal exactly | C5, R25 |
| Target | The action deposit, both registration deposits and the smallest balance that the campaign's address must hold | R21 |
| Saving campaigns | No. Campaigns are read from the chain when a page asks for them, so the chain data rule needs no new exception | R16, [Reading campaigns](#reading-campaigns) |

## Requirements

### All pages

- **R1** Deposits, lifetimes, epoch dates and size limits are read from the chain for each page and each transaction. None is written into the code or the translated texts.
- **R2** When the chain cannot be read, the page says so and offers "Try again". It never shows zero, an empty list or a guess. Nothing can be signed meanwhile.
- **R3** Every state on the [boards](#boards) is built, in both themes. Everything works by keyboard, with a screen reader and at 375 px, where the page never scrolls sideways.
- **R4** All text is in the six languages. A native speaker checks the texts about deposits and risks in each.
- **R5** Submission and crowdfunding each have their own public setting, and both are off by default. With submission off, the entry points are hidden and drafts are kept. With crowdfunding off, creating and pledging stop, in the API too. Withdrawing, closing and refunds never depend on either setting.

### Draft

- **R6** A signed-in person writes an action of either type with the fields in [Draft fields](#draft-fields). Drafts are saved on the server and only their owner can read, change or delete them.
- **R7** A draft saves when typing pauses. When saving fails, the text stays on the page with "Not saved yet" and "Try again".
- **R8** Each field is checked as the person types, and a refused value has its reason from [Draft fields](#draft-fields) next to it.

### Document

- **R9** The draft becomes a CIP-108 document. Its fingerprint is made from the exact bytes that are uploaded.
- **R10** The document is then fetched from its public address and compared. Submitting stays off until the fingerprint matches. Each failure has its own reason from [Document address](#document-address).
- **R11** Any change to the draft after hosting makes the hosted copy out of date, and it must be hosted again. A person may give the address of a document they host themselves. It gets the same check, through the existing `MetadataFetcher`, which refuses private network addresses, also after a redirect.

### Submit with your own deposit

- **R12** Before signing, the site checks the balance, that the return address and each receiving address are registered, and that the guardrails script is included when the constitution names one and the action is a treasury withdrawal. Each failed check stops the submission and says what to do.
- **R13** The review shows the type, document address, fingerprint, deposit, return address, fee, last day for votes and the latest date the deposit is back. It says "You cannot change or withdraw an action after you submit it."
- **R14** The return address is the stake address of the wallet that pays. A person who signs elsewhere gets a transaction file, and the signed file is accepted only when it is the reviewed transaction.
- **R15** After submitting, the person sees the states in [Following the deposit](#following-the-deposit), read from the chain when the page opens.

### Reading campaigns

- **R16** Campaigns are read at request time through `BlockfrostService` and are not stored. An answer may be reused for at most 60 seconds. Building a transaction always reads the chain again. When the chain cannot be read, the API returns `503`.
- **R17** A campaign is offered for pledging only when it passes every check in [Checks on a campaign](#checks-on-a-campaign). A campaign that fails is not in the list. Its own page names the reason and has no pledge button, but a backer can still withdraw there.

### Create a campaign

- **R18** A campaign starts from a draft whose document passed its check. The proposer chooses a deadline, from 1 to 60 days ahead, and whether pledges above the goal are allowed.
- **R19** [Who may create](#open-questions-answered) is enforced by the API: on mainnet, a campaign of a proposer who is not approved fails its checks. The proposer is the payment key that the campaign stores, so an approval (here) and a pause (R35) belong to that key.
- **R20** The pool comes from a server setting for each network. Without one, creating campaigns is off. The campaign page names the pool and says who runs it.
- **R21** The target is the sum in [Target](#target), worked out from the chain when the campaign is created.
- **R22** The creating transaction publishes the document's address and fingerprint in its [metadata](#published-promise). This is the promise that R33 compares with.
- **R23** The review says "The action, the goal and the deadline cannot be changed after you create the campaign." A document that we host stays pinned once an action or a campaign uses it, also after the campaign is closed, because the chain still points to it.

### Pledge and withdraw

- **R24** Anyone can read the list and a campaign without a wallet. A campaign shows its full document, the exact effect of its action, raised, goal, deadline, pool, audit state and the risks. The risks stay on the page until the campaign is closed, missed or no longer offered. The document has the same safe display as on [action pages](governance-action-full-text-ipfs.md).
- **R25** An amount that the contract would refuse is stopped before signing, with its reason: below the minimum of ₳2, above what is left when extra pledges are not allowed, after the deadline, or more than the wallet holds. When less than the minimum is left, and extra pledges are not allowed, the only amount offered is exactly what is left.
- **R26** The risk texts stand beside the pledge button and again in the review. The person ticks "I have read the risks" before "Sign" is on. The tick is never set in advance.
- **R27** When someone else's pledge was first, the site reads the campaign again, explains it and asks for a new signature. It never sends a second pledge while the first could still succeed.
- **R28** A backer sees what they can withdraw now, in part or in full. When it is nothing, they see why and from when. The amount comes from the share tokens in the wallet.
- **R29** When the chain's deposits change before submission, pledging stops and the page says "The chain's deposits have changed, so this campaign can no longer be submitted. You can withdraw your pledge."

### Submit a funded campaign

- **R30** The proposer registers, submits and votes in that order. The page shows the next step, and each step can be taken later, on another device too.
- **R31** Registering and submitting are offered only when the goal is reached and the deadline has not passed, and submitting only to the proposer. The proposer gets the time that is left.
- **R32** Each transaction is checked against the chain's size limit before signing.
- **R33** After submission, the document's fingerprint is compared with the promise. The result is on the campaign page and the action page: "Same document as promised", "Different document", or "Not compared yet" when one of them cannot be read.
- **R34** For a different document, both pages show the [mismatch warning](#document-mismatch) with both documents linked, and the site does not offer the campaign's vote.
- **R35** After a mismatch, that proposer cannot create another campaign until a person at Lido Nation has reviewed it.

### Close and refund

- **R36** Any signed-in wallet can close a campaign when the contract allows it. Before that, the page gives the date. The proposer is never needed for a refund.
- **R37** Backers get back exactly what they pledged, less the network fee of their own transaction. The page shows what each is owed, what must happen first and when.
- **R38** Staking rewards have their own line, which says that they went to the Cardano treasury. They are never shown as part of a refund.
- **R39** When everyone is refunded, the proposer can remove the empty campaign. Its page stays readable from its transactions.

## Draft fields

| Field | Rule | Refused with |
| --- | --- | --- |
| Title | Required, up to 80 characters, plain text | "This field is required." or "Use 80 characters or fewer." |
| Abstract | Required, up to 2,500 characters | "This field is required." or "Use 2,500 characters or fewer." |
| Motivation, rationale | Both required | "This field is required." |
| References | Optional. Each has a label and an address | "Give this reference a label and an address." |
| Receiving address | Treasury withdrawal only, one or more. A stake address of this network, used once | "This is not a Cardano address." or "This is a payment address. Use a stake address, which starts with stake." or "This address is for another network." or "This address is already in the list." |
| Amount | Treasury withdrawal only. More than zero, with up to 6 decimals, and no more than the treasury holds | "Enter an amount above zero." or "Use 6 decimals or fewer." or "The treasury holds less than this." |

- The title and abstract limits are those of CIP-108. The whole document is at most 64 KB, as for vote rationales.
- Required fields are checked when the person goes on to the document, not while they write.
- On Preview a stake address starts with `stake_test`, and the message says so.
- A person can have 20 drafts. Dates are not saved in a draft, because they depend on the day it is submitted.

### Document address

These reasons are for a document that a person hosts themselves. The last three can also follow after we have hosted it.

| Problem | Refused with |
| --- | --- |
| Not `https` or `ipfs`, or an address in a private network | "Use a public address that starts with https:// or ipfs://." |
| Over 128 bytes, the chain's limit for an anchor | "This address is too long for the chain. Use 128 characters or fewer." |
| No answer | "We could not fetch this document. Check the address and try again." |
| Over 64 KB | "This document is larger than 64 KB." |
| Another fingerprint | "The public copy has another fingerprint, so it cannot be submitted." |

## Following the deposit

| State | What shows |
| --- | --- |
| Waiting | "Waiting for the chain to include your action." After a rollback the page returns here |
| Live | "Voting until (date)" and "Your deposit comes back by (date)" |
| Enacted, or expired without the deposit | "Your deposit comes back on (date)" |
| Deposit returned | "Your deposit is in your reward balance", with the address and "Collect" |
| No vote delegation | "Before you can collect it, your stake key must choose a DRep or one of the two default options", with a link |
| Collected | "You collected your deposit on (date)" |
| Cannot be read | "We cannot read the chain just now. This says nothing about your deposit." |

The deposit arrives in the reward balance and not as a payment, and every state before "Collected" says so. Use the page of [spec 820](820-transaction-confirmation.md) until the action is settled, then the action page.

## Campaign rules

### Target

`goal = action deposit + stake registration + DRep registration + smallest balance of the address`

On mainnet the first three are ₳100,502 today. The smallest balance follows from the size of what the campaign stores, and is about ₳3. #971 works it out from the chain. All of it comes back when the campaign is closed. The address cannot be empty at the start, so the proposer also puts in that smallest balance when creating the campaign, and gets it back by removing the empty campaign.

### What the contract must enforce

The site cannot stop a person who builds their own transaction, so these rules belong in the contract. Crowdfunding is not switched on for mainnet before the audited contract has all of them. The differences from today's version are for the tickets. They are not described here until Mesh has said how it wants to receive them (#959), because this repository is public.

| Rule | The contract must enforce | Ticket |
| --- | --- | --- |
| C1 | Only the proposer can submit the action | #966 |
| C2 | A campaign can be registered only when its goal is reached and before its deadline | #966 |
| C3 | The action can be submitted only before the deadline | #966 |
| C4 | Until the action is submitted, any holder of share tokens can withdraw | #966 |
| C5 | A pledge below the minimum is accepted only when it reaches the goal exactly | #966 |
| C6 | A campaign's transactions hold its own action, one Yes vote on it and its own delegations, and nothing else of that kind | #967 |
| C7 | On closing, the staking rewards, and nothing else, go to the Cardano treasury. The returned deposits and all other ada of the campaign, such as extra pledges, stay in it for the backers | #968 |
| C8 | A campaign's ada never mixes with that of another campaign | #965 |

- **After registration** the two registration deposits, ₳502 today, are outside the campaign's balance. Backers can still withdraw the rest. The last ₳502 waits until the campaign is closed after its deadline. The site offers registering and submitting one after the other to keep this time short.
- **A withdrawal after the goal is reached** can bring the campaign below its goal. It then shows as open again and takes pledges until the deadline.
- **Rewards are not shared among backers**, because one share token is worth exactly one lovelace.

### How long ada can be locked

Until submission a backer can leave at any time, except for the last ₳502 after [registration](#what-the-contract-must-enforce). After submission, the ada is locked until both of these have happened, and someone has closed the campaign:

1. The deposit is back, at the latest when epoch N + lifetime + 2 starts, with N the epoch of submission.
2. The deadline has passed.

The latest date for a campaign takes its deadline as the day of submission. With the longest campaign of 60 days, that is about 100 days after it was created on mainnet. Closing has no date of its own, so the text says that it can take longer.

### Campaign states

| State | When | What a backer can do |
| --- | --- | --- |
| Open | Below the goal, before the deadline | Pledge, withdraw |
| Funded | Goal reached, not submitted, before the deadline | Withdraw. Pledge when extra pledges are allowed |
| Submitted | The action is on chain | Nothing. The page gives the latest date |
| Voted | The campaign's Yes vote is cast | The same |
| Ready to close | The deposit is back and the deadline has passed | Close, then withdraw |
| Missed | The deadline passed without submission | Withdraw. If it was registered, close first to free the last part |
| Refunding | Closed, and some share tokens remain | Withdraw |
| Closed | Everyone is refunded | Nothing to do |

"Not offered" replaces the state of a campaign that fails a [check](#checks-on-a-campaign) before submission. "Missed" is the word for every campaign that was not submitted in time, also when it had reached its goal.

### Checks on a campaign

| Reason code | The check |
| --- | --- |
| `scripts_differ` | Its token, share and stake scripts follow from its starting payment |
| `bad_start` | It has one campaign token and began with nothing raised |
| `deposits_differ` | Its stored deposits are those of the chain now |
| `target_too_low` | Its goal covers the [target](#target) |
| `deadline_out_of_range` | Its deadline was at most 60 days after its creation |
| `pool_not_allowed` | Its pool is the one of R20 |
| `no_promise` | Its creating transaction has a [promise](#published-promise) |
| `document_differs` | The hosted document has the promised fingerprint |
| `document_unread` | The hosted document can be read. When it cannot, the page does not say that it differs |
| `action_differs` | The action it promises has the hash that the contract stores |
| `proposer_not_approved` | Its proposer may create campaigns (R19) and is not under review (R35) |

`deposits_differ`, `document_unread` and `proposer_not_approved` can start after people have pledged. Such a campaign leaves the list, and its page keeps its figures and the way to withdraw. None of them applies after submission, so a campaign with a mismatch stays visible with its warning.

### Published promise

The metadata of the creating transaction has one entry, under a label that #971 registers in CIP-10:

| Key | Value |
| --- | --- |
| `v` | `1` |
| `action` | The governance action as JSON text, so that anyone can work out its hash. It is a list of strings, like `url` |
| `url` | The document's address, as a list of strings. Metadata strings hold 64 bytes, and an `ipfs://` address is longer |
| `hash` | The document's fingerprint, 64 hexadecimal characters |

Each string is cut at 64 bytes and never inside a character. Joined in order, the list gives the original text.

### Finding campaigns

All campaigns share the payment script of the main contract. The gateway lists what is at that script, and each campaign's stored settings are there. The creating transaction gives the promise and never changes, so the gateway can cache it. A removed campaign is no longer at the script. Its address still works, because its token has a minting and a burning transaction.

Our database keeps no chain data about campaigns. It keeps three things of our own: a link from a draft to the campaign token its owner created, the proposers that Lido Nation has approved (R19), and the result of each mismatch review (R35). A job that warns about campaigns nobody has closed (#979) may read the chain, and stores nothing.

## What backers are told

These texts stand on the campaign page and in the pledge review. Names in brackets are filled in from the chain and the campaign.

| Key | Text |
| --- | --- |
| `locked` | Once the action is submitted, you cannot withdraw until it ends and the campaign is closed. |
| `latest` | If it is submitted on the last day, your ada could be locked until {date}. It can take longer if nobody closes the campaign. |
| `registered` | Before submitting, the proposer sets aside {amount} of the pledges for registrations. If backers withdraw after that, the last ones wait for this part until the campaign is closed. |
| `text` | The proposer could submit a different text from the one shown here. The contract cannot prevent that. |
| `tokens` | Your share tokens are your claim to the refund. If you send them away, you give away your refund. |
| `vote` | While it is locked, your ada also votes Yes on this action. |
| `contract` | A contract holds your ada. Lido Nation cannot return it for you if something goes wrong. |
| `gain` | You get back what you pledged and nothing more. Staking rewards go to the Cardano treasury. |

- The audit state stands above the texts: "This contract has not been audited yet." until #978, then a link to the report.
- Do not write safe, guaranteed, risk-free, invest, return on, or donate. A pledge is not a gift, and it earns nothing.

### Document mismatch

The fingerprint decides. The same document at another address is a match.

- On the campaign page: "The submitted document is not the one that was promised. Your refund is not affected, but your ada stays locked until the campaign is closed. That is possible from {date}." The date follows from [How long ada can be locked](#how-long-ada-can-be-locked).
- On the action page: "This action was paid for by a campaign that promised a different document."
- Both link "Promised document" and "Submitted document".
- Someone else can still cast the campaign's Yes vote with their own transaction. The page then shows the vote as it is on chain.

## Addresses

| Page | Address |
| --- | --- |
| Your drafts, and starting one | `/cardano-governance-actions/submit` |
| One draft, its document, and its review | `/cardano-governance-actions/submit/[draft]`, with `step` as `write`, `document`, `deposit`, `campaign` or `review` |
| Campaign list | `/cardano-governance-actions/campaigns` |
| One campaign | `/cardano-governance-actions/campaigns/[token]`, where `token` is the policy ID of the campaign token |

Draft pages are `noindex`. The list and the campaigns that pass their checks are in the sitemap. The [actions list](ui-ux/14-governance-actions.md) links to both "Submit an action" and "Campaigns".

## Boards

In [`958-submission-boards.html`](ui-ux/assets/958-submission-boards.html). Download it and open it in a browser. Choose a board, 1440 or 375 px, and light or dark. `#campaign-open/375/dark` in the address opens one board directly.

Every person, action, address and amount raised is invented. Deposits and the lifetime are those of mainnet on 1 January 2027, and the dates follow from them. The ₳3 balance is an estimate.

| Board | What it shows |
| --- | --- |
| `drafts` | Your drafts, and the choice of type |
| `draft-info` | Writing an info action |
| `draft-withdrawal` | Writing a treasury withdrawal with two receiving addresses |
| `draft-errors` | A payment address, another network and a zero amount |
| `draft-not-saved` | Saving failed, and the text stays |
| `host` | Hosting the document, or giving your own address |
| `host-own` | The address of a document the person hosts themselves, refused |
| `host-checking` | The document is being fetched and compared |
| `host-passed` | The fingerprint matches |
| `host-failed` | The fingerprint differs |
| `host-outdated` | The draft changed after hosting |
| `deposit-choice` | Paying the deposit yourself or raising it |
| `review` | The last review before signing |
| `review-blocked` | The return address is not registered and the balance is too low |
| `track-waiting` | Waiting for the chain |
| `track-live` | Voting is open |
| `track-expired` | The action expired and the deposit is on its way |
| `track-returned` | The deposit can be collected |
| `track-no-delegation` | The stake key must choose a DRep first |
| `track-collected` | The deposit was collected |
| `track-unavailable` | The chain cannot be read |
| `create` | Setting up a campaign |
| `create-review` | The review before creating a campaign |
| `campaigns` | The campaign list |
| `campaigns-loading` | Loading |
| `campaigns-empty` | No campaign is open |
| `campaigns-unavailable` | The chain cannot be read |
| `campaign-open` | Open, with the risks beside the pledge button |
| `campaign-funded` | Goal reached, with the proposer's next step |
| `campaign-submitted` | Submitted, and the document is the promised one |
| `campaign-voted` | The campaign's vote is cast |
| `campaign-ready` | The deposit is back, and anyone can close the campaign |
| `campaign-missed` | The deadline passed without submission |
| `campaign-refunding` | Closed, and backers are withdrawing |
| `campaign-closed` | Everyone is refunded |
| `campaign-failed-checks` | A campaign that fails a check |
| `campaign-deposits-changed` | The chain's deposits changed before submission |
| `campaign-off` | Crowdfunding is switched off, and withdrawing still works |
| `pledge` | The pledge review with the risks |
| `pledge-last` | Less than the minimum is left |
| `pledge-retry` | Someone else pledged first |
| `withdraw` | Withdrawing before submission |
| `refund-locked` | Nothing can be withdrawn yet, and why |
| `refund-close` | A backer can close the campaign |
| `refund-ready` | The refund can be collected |
| `refund-done` | The refund is paid |
| `mismatch-campaign` | A different document, on the campaign page |
| `mismatch-unknown` | The submitted document cannot be read yet |
| `mismatch-action` | The same, on the action page |

`python3 -m unittest test_submission_boards` in `docs/specs/ui-ux/checks` checks that this spec and the boards agree.

## Test cases

| Test | Requirement | Case | Ticket |
| --- | --- | --- | --- |
| T1 | R1 | Change each deposit, the lifetime and the size limit in the gateway's answer: every amount, date and transaction follows | #962, #971, #974 |
| T2 | R2 | The gateway fails on each page: "Try again", no zero, and nothing to sign | #963, #970, #973 |
| T3 | R3 | Each board state is reached in a test. The accessibility run passes at 375 px in both themes | #964, #973, #979 |
| T4 | R4 | No text is missing in six languages, and the native check of the deposit and risk texts is recorded | #964, #979 |
| T5 | R5 | With crowdfunding off, the API refuses to prepare a campaign or a pledge, and a backer can withdraw, close and collect. With submission off, a draft is still there when it is back on | #964, #979 |
| T6 | R6 | Another person gets 404 for reading, changing and deleting a draft. A draft opens on a second device. The 21st draft is refused | #960 |
| T7 | R7 | The connection drops while typing: the text stays, and "Try again" saves it | #960 |
| T8 | R8 | Each refusal in the draft table shows its reason, with a payment address, the other network, zero, seven decimals and more than the treasury holds | #960 |
| T9 | R9 | The document passes the CIP-108 schema, and its fingerprint is that of the uploaded bytes | #961 |
| T10 | R10 | One changed byte, an address that does not answer, a file over 64 KB, an address over 128 bytes, and a private address, directly and after a redirect, each block submission with their own reason | #961 |
| T11 | R11 | Editing one letter after hosting blocks submission until it is hosted again. A document at the person's own address passes and fails the same check | #961 |
| T12 | R12 | Low balance, an unregistered return address, an unregistered receiving address and a missing guardrails script each stop before signing | #962 |
| T13 | R13 | Decode the transaction of both types: every field equals the review. The latest date for an action submitted in epoch 668 is the start of epoch 676 | #962 |
| T14 | R14 | A signed file with one changed output is refused. A declined signature changes nothing | #962 |
| T15 | R15 | Each row of the deposit table, and a rollback that returns to Waiting | #963 |
| T16 | R16 | Pledge, withdraw and roll back: the totals follow the chain within 60 seconds. No table holds campaign figures. A failure is 503 and never an empty list | #970 |
| T17 | R17 | One failing example for each reason code: not in the list, no pledge button, and withdrawing still works | #970, #973 |
| T18 | R18 | An unchecked document and a deadline in the past, under 1 day or over 60 days are refused | #971 |
| T19 | R19 | On mainnet an unapproved proposer cannot create one, and a campaign they made elsewhere is `proposer_not_approved` | #970, #971, #979 |
| T20 | R20 | Without a pool setting, creating is off. Another pool is `pool_not_allowed`. The pool and who runs it are on the page | #970, #971 |
| T21 | R21 | The goal is the sum of its four parts, and a goal one lovelace lower is `target_too_low` | #970, #971 |
| T22 | R22 | The promise in the metadata gives the hosted document and the stored action hash, also with an address and an action over 64 bytes | #971 |
| T23 | R23 | The review has the sentence, and the document is still pinned after closing | #971 |
| T24 | R24 | The list and each campaign state open without a wallet, with the full document and the effect of a treasury withdrawal | #973 |
| T25 | R25 | With ₳1.5 left, only ₳1.5 is offered, and the contract accepts it. With extra pledges allowed, ₳2 is accepted too. Too little, too much, too late and more than the balance are stopped before signing | #966, #972 |
| T26 | R26 | Every risk text is on the page and in the review with its date. "Sign" is off until the box is ticked, and the box starts empty | #972, #973 |
| T27 | R27 | Two pledges at once both succeed after one new signature, and neither person pays twice | #972 |
| T28 | R28 | Withdraw part and all before submission, also above the goal. After submission the amount is zero, with the reason and date. Share tokens sent to another wallet move the refund there | #966, #972 |
| T29 | R29 | The action deposit changes while a campaign is open: pledging stops and withdrawing works | #970, #972 |
| T30 | R30 | Close the browser after registering, and go on from another device | #974 |
| T31 | R31 | Another wallet cannot submit. Registering below the goal, and registering or submitting after the deadline, fail in the contract and are not offered | #966, #974 |
| T32 | R32 | Each transaction of both types is under the limit read from the chain | #974 |
| T33 | R33, R34 | The same document, the same one at another address, a different one and one that cannot be read each give their result on both pages. A different one has no vote button | #974 |
| T34 | R35 | After a mismatch the proposer cannot create a campaign until the review is recorded | #971, #974 |
| T35 | R36 | A wallet that is not the proposer's closes a campaign. Closing too early is stopped with the date | #975 |
| T36 | R37 | Three backers get exactly their pledges back, from a campaign that ended, one that missed its goal and one that was registered but not submitted | #975, #976 |
| T37 | R38 | With rewards, the whole reward is in the treasury donation and no refund changes, also when extra pledges are still in the campaign. Closing without rewards works | #968, #975 |
| T38 | R39 | After removal the campaign's address still shows its history | #975 |
| T39 | R1 to R39 | The spec and the boards agree: every requirement has a test, every open question one answer, and every state a board | #958 |

T39 is `test_submission_boards.py`. The contract rules C1 to C8 are tested in the contract by the ticket beside each.

## Decisions to confirm

1. **The risk texts** in [What backers are told](#what-backers-are-told). Lido Nation must approve them before #972 and #973 are built.
2. **The mainnet stake pool** (R20). If Lido Nation runs it, the campaign page says so.
3. **Withdrawing until submission** (C4). It protects backers, and lets one large backer bring a funded campaign below its goal.
4. **No submission after the deadline** (C3) and **rewards to the Cardano treasury** (C7). Both are contract changes that #966 and #968 offer to Mesh.
5. **Approved proposers only** on mainnet at first (R19), and the pause after a mismatch (R35). Lido Nation must name who approves and reviews.
6. **The limit of 60 days** (R18). It is a rule of our site, and the contract does not enforce it.
