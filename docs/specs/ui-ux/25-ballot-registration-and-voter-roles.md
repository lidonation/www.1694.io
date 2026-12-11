# 25 — The ballot, DRep registration, and voting for stake pools and committee members

| Field | Reference |
|---|---|
| Ticket | [Role survey answers, #648](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/issues/648) for the section 7.5 Review API addition; [Bring the older specs in line with spec 25, #658](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/658) for section 13 and the amendments to specs 01, 19, 20 and 21 and the role sign-in spec |
| Status | Draft for review. The API is implemented; role-vote dialog integration and Preview index acceptance remain unverified. Section 13 (#658, 11 December 2026): files 38–41 drawn and structurally checked; copy reconciliation and interactive walkthroughs remain open. |
| Code baseline | Section 7.5 Review API checked 11 December 2026 against `feat/648-role-vote-surveys` at `3de09bcf`; the original design baseline below is unchanged. Section 13 and the amended specs written 11 December 2026 against `release/2.0.0` at `357be4f7`. |
| Design source | Spec 25 section 7.5 and the review boards linked from #648; no new design decision is introduced by this API note. Section 13: Penpot files 38–41, linked per board family. |

Draft for review, written 10 December 2026 against `release/2.0.0` at `29d350a61`. Requested by Darlington on 10 December 2026. Risks R3 and R4 (section 11) updated 11 December 2026 against `release/2.0.0` at `3615c5b1`, with the build of [#645](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/issues/645). Section 12 records the original proposed work list.

It amends [spec 20](20-voting-center-drep.md) (section 10, the vote dialog; section 11, voting on several actions), [spec 19](19-voting-center.md) (section 2, who votes; section 3, who may signal; section 4, the roles our own survey admits; section 7, fees; section 9, sentiment), [spec 21](21-voting-center-delegator.md) (the signal screen names the pool as well as the DRep), [spec 01](01-redesign-brief.md) ("What stays on 1694.io and what opens GovTool") and [`voting-center-role-sign-in.md`](../voting-center-role-sign-in.md) (two new roles). It builds on [spec 24](24-voting-center-team-and-script-dreps.md) (section 6, collecting signatures) and [spec 06](06-profiles-and-metadata.md) (the metadata a registration can carry).

**Prototype:** [`assets/ballot-prototype.html`](assets/ballot-prototype.html). One self-contained page, light and dark, with a reduce-motion switch. Every action, size, block and wallet response in it is invented and simulated. It shows the ballot filling, the second transaction appearing, signing all, a declined second transaction, and votes landing in a block. It does not show the registration screens, the Cardano Signer signing page, or the docked bar on a phone.

**Penpot:** files 38–41 are drawn. See [board coverage](#13-penpot-board-coverage) for the read-back and the remaining design verification.

## 1. What changes, in one table

| Area | Today on `release/2.0.0` | After this spec |
|---|---|---|
| Choosing several votes | A separate "Batch: choose actions" step with a tick-list and one line of text for the number of transactions | A **ballot** that is always present in the Voting Center. Choosing a vote adds it. Each transaction is drawn as a bar that fills |
| Signing several transactions | One after another; each is confirmed before the next is signed ("You will sign twice") | Every transaction is built first, then **all are signed in one step**, then all are sent |
| Seeing the result | One status badge per transaction | Each vote is shown landing in its block, with motion |
| Who can vote here | DReps | DReps, **stake pools** and **constitutional committee members** |
| Becoming a DRep | "Registration happens on GovTool" | **Registration, update and retirement on 1694.io** |
| Words about GovTool | Several places say voting and registration happen on GovTool | Removed. GovTool is named only where 1694.io really depends on it (section 9) |

## 2. Decisions

Settled by Darlington on 10 December 2026:

| # | Question | Decision |
|---|---|---|
| D1 | Where the ballot lives | Persistent across the Voting Center: the queue, action review and the rationale page |
| D2 | One-approval signing | Used where the wallet offers it; otherwise the prompts come back to back with no waiting between them |
| D3 | Independence | Each transaction stands on its own. A declined or failed transaction never stops another |
| D4 | Honesty of the motion | Votes in one transaction land in one block. The motion may stagger them; the words name the transaction and the block |
| D5 | DRep registration | Moves onto 1694.io |
| D6 | Stake pools and committee members | They vote and sign on 1694.io too |
| D7 | Sponsored transactions | Unchanged: each transaction of a ballot counts as one of the wallet's ten |
| D8 | Surveys and sentiment for pools and committee members | In this release (section 7.5). This replaces the earlier proposal to leave them out |
| D9 | Network sentiment | One network-wide aggregate of delegators' signals per action, with the confidence label, flags and trend. It is the third signal on a single action, beside the voter's own delegators and the voting bodies' votes, and it is the committee member's sentiment (section 7.6). Settled 10 December 2026 |
| D10 | Who may signal | Only a wallet delegated to a DRep, as today (spec 19, section 3). A wallet delegated to a pool but to no DRep cannot signal; to signal to their pool, a person must also delegate to a DRep. The limit stays ten sponsored transactions per wallet. Settled 10 December 2026; this reverses the earlier proposal to admit pool-only wallets |
| D11 | Notes for pools | A pool reads its delegators' public notes. Private notes stay DRep-only in this release |
| D12 | Committee members that are a group | A committee member whose votes are made by several people gets the full team treatment of spec 24: roles, a shared draft, approval, then signatures. Action review also lists each committee member's vote (section 7.7). Settled 10 December 2026 |
| D13 | A pool's panel when the pool cannot answer the survey | The panel is shown whenever a survey that matches the action exists, even when that survey does not admit pools and ours for pools is not published yet. With no answers it shows the no-response message. Only the pool's own survey answer is left out (section 7.5). Settled 10 December 2026 |
| D14 | Fees for pools and committee members | They can pay their own fee, like a DRep: "1694.io pays the fee" or "I pay the fee", with the donation (section 6). Settled 10 December 2026 |
| D15 | Choices made while drawing Penpot file 41, approved 10 December 2026 | Every sentiment panel opens with a "Measured among" line naming its base; the voting bodies' votes are their own section with one row per body; on the public action page the GovTool panel is removed and a signed-in voter gets a Voting Center card (sections 7.6 and 9) |
| D16 | Four more choices from Penpot file 41, approved 11 December 2026 | A "Voting as" line under the page title; the "You answer once per action" sentence on the signal screen; a "Not counted" line under network sentiment; the order of the three signals at 1280 and 1536 px (sections 7.3, 7.5 and 7.6) |
| D17 | Six choices from the committee team boards in Penpot file 40, approved 11 December 2026 | An approved draft leads with "Add to the team's ballot"; "Sign all" sends each transaction as soon as it has its signatures; what stays when the hot credential changes; the order and count line of the members' votes list; the threshold wording; joining with `cardano-cli` (section 7.7) |

Proposed here, for approval with this spec:

| # | Question | Proposal | Why |
|---|---|---|---|
| P1 | The name | "Your ballot" | Plain, and it reads correctly for all three roles |
| P2 | One vote | The "Review and vote" dialog of spec 20 section 10 stays as "Vote now": it sends that one vote and leaves the rest of the ballot alone | A DRep with one urgent vote should not have to empty the ballot first |
| P3 | How a pool or committee member signs | Settled by Darlington, 10 December 2026: **Cardano Signer is the default** for sign-in and for votes. A browser wallet is second, offered when it holds the key. A `cardano-cli` witness file is third (sections 7.2 to 7.4) | Pool cold keys and committee hot keys are rarely held in browser wallets, and Cardano Signer is the offline path the site already has |
| P5 | Registration scope | Register, update the metadata anchor, and retire, for key-based DReps. Script DReps register through spec 24's signature collection | Retiring returns the deposit; offering the way in without the way out would be wrong |
| P6 | Fee for registration | The person pays. Not sponsored | The deposit must come from their wallet anyway |

## 3. The ballot

### 3.1 What it is

The ballot is the set of the signed-in voter's saved choices that are marked "in the ballot". It is stored on the server with the saved choice that already exists (spec 20, section 5), so it survives a refresh and follows the voter to another device. It belongs to one role and one credential; it is never shared between a person's DRep and pool roles.

- Choosing Yes, No or Abstain on an action adds that vote. Changing the choice updates it in place. "Remove from ballot" takes it out and keeps the saved choice.
- An action that closes, is enacted or is dropped leaves the ballot by itself, with a line saying so. It is never packed.
- A vote already on chain can be added again with a different choice; the row says "Changes your vote from No to Yes".

### 3.2 Where it sits

| Width | Placement |
|---|---|
| 375 and 768 px | A bar docked to the bottom of the screen: "3 votes · 1 transaction · 58% full" and "Review". It opens a sheet with the full ballot. The bar is not shown while the ballot is empty |
| 1024 px | The same bar; the sheet is a 480 px drawer from the right |
| 1280 and 1536 px | On the queue, a 432 px column on the right. On action review and the rationale page, where that column is "Your vote", the docked bar is used |

The docked bar never covers the last row of a page: the page gets bottom padding equal to the bar's height. Focus moves into the sheet when it opens and returns to the bar when it closes.

### 3.3 The transaction bar

Each transaction is a card: "Transaction 1 of 2", a bar, a line of figures, then its votes in order.

- The bar is the transaction's size against the live maximum (`maxTxSize` from the protocol parameters, 16,384 bytes today). The first segment, hatched, is what every transaction carries (inputs, outputs, fee, signatures). Then one segment per vote, as wide as that vote's bytes: the vote, its rationale anchor, and its survey answer when one is included.
- The segment's colour is the choice. The choice is also written on the vote's row, so colour is never the only signal. The bar has a text alternative: "Transaction 1 is 97% full".
- The figures: "5 votes · about 15,902 of 16,384 bytes · 97% full".
- **Order** is unchanged from spec 20 decision 9: closing soonest first, so the most urgent votes are in the first transaction. Adding an urgent vote can push a later one into the next transaction; the rows move, they do not jump.
- **A second transaction appears** the moment the next vote would not fit. The card enters below the first with its own bar. There is no limit on the number of transactions other than the live actions available.
- **Sizes are the server's.** The browser shows an estimate at once and marks it "about"; `planDrepBatch` (and its pool and committee equivalents) returns the real plan, and the bar settles to it. The split shown before signing is always the server's plan, never the estimate.

Under the cards: the count of votes and transactions; "Each transaction stands on its own" when there is more than one; and the fee line of section 6.

### 3.4 States

Empty ("No votes yet. Choose Yes, No or Abstain on an action and it appears here"); loading; one transaction; several; plan unavailable (the estimate is shown, signing is disabled, "Try again"); an action left the ballot; signing; sending; all confirmed; some declined; not accepted by the network; not confirmed in time. The words for the outcomes are those of spec 20 section 10.

## 4. Signing everything at once

1. **Build.** "Sign all 2 transactions" asks the server to build every transaction of the plan. Nothing is signed until all are built.
2. **Check.** Immediately before signing, the server re-reads each action. A vote on an action that has closed makes its whole transaction invalid, so that vote is removed, the plan is rebuilt and the voter is told which vote left and why. Each transaction's validity ends no later than the earliest close among its actions.
3. **Sign.** For a browser wallet (for Cardano Signer and `cardano-cli`, section 7.4 applies, to DReps as well): if the wallet offers signing several transactions in one approval, it is used. If not, `signTx(tx, true)` is called for each, back to back. Nothing is sent while prompts remain.
4. **Send.** Every signed transaction is submitted. A declined one is not sent; its votes stay in the ballot with "Sign transaction 2 again".
5. **Watch.** Section 5.

**Independence (D3).** A sponsored transaction spends only the platform wallet's inputs, and the build reserves different inputs for each, so none depends on another. When the voter pays, the build picks separate inputs from their wallet for each transaction. If the wallet does not hold enough separate inputs, the later transaction spends the change of the earlier one; the review then says "Transaction 2 can only be sent after transaction 1 is confirmed", and it is held until then. This is the only case where one waits on another, and it is always stated before signing.

The existing guarantees stay: a lost response is never shown as a rejection, and "Try again" never re-sends a submitted transaction.

## 5. Showing each vote go on chain

Each transaction moves through four steps, each written as text on its card: **Waiting for signature**, **Signed**, **Sent to the network**, **In block 11,482,195**. "In block" is shown only when 1694.io's reader has seen the transaction on chain.

When a transaction is seen in a block:

1. A block card appears in the "On chain" strip, headed with the block number.
2. Each of the transaction's votes leaves its row in the ballot and travels to the block card, one after another in ballot order, and is stamped with a tick and its choice.
3. The matching segment of the bar empties as its vote lands.
4. On action review, that action's tally bar grows by the voter's voting power, marked "pending" until the tally itself reports it.

Rules:

- **Motion never holds information back.** The card's status text and the live-region message change at once; the motion follows.
- **Time.** A vote's travel takes about 350 ms; votes start about 120 ms apart; a transaction of any size finishes within 1.5 seconds. Only position, scale and opacity are animated.
- **Reduced motion.** With the system setting on, nothing travels or scales. Rows change place and state at once. Every word and figure is the same.
- **Announcements.** One per transaction: "5 votes in transaction 1 are on chain, in block 11,482,195". Never one per vote.
- **Leaving.** The work continues on the server if the voter closes the page. On return, the ballot shows where each transaction stands, with no replay.
- **No flashing**, no sound, no confetti. This is a public record being written.
- The build uses the `motion` package already in the frontend. The prototype uses the browser's view transitions to show intent only.

When all are confirmed: "8 votes are on chain", each with a link to its transaction, and "Back to your queue".

## 6. Fees

Unchanged from spec 19 section 7, applied per transaction (D7). The ballot says, before signing, "Uses 2 of your 7 remaining sponsored transactions". When the ballot needs more than remain, the first transactions are sponsored and the rest are "I pay the fee", each labelled. The donation is offered once per ballot, not per transaction.

Pool and committee transactions are sponsored on the same count, held per credential, and offer the same two choices as a DRep's: "1694.io pays the fee" while sponsored transactions remain, or "I pay the fee" with the estimate and the donation (D14). A pool's cold key and a committee member's hot key hold no ada, so "I pay the fee" needs a connected browser wallet: its inputs pay, and it signs for them in the browser, beside the role key's signature collected by section 7.4. Without a connected wallet the choice is shown disabled with that reason. For a team, the wallet of the signer who builds the transaction pays.

## 7. Stake pools and committee members

### 7.1 What each may vote on

The queue shows a role only the actions it may vote on. Elsewhere an action says, in words, when the signed-in role does not vote on its type.

| Action type | DRep | Stake pool | Committee member |
|---|---|---|---|
| No confidence | Yes | Yes | No |
| Update committee | Yes | Yes | No |
| New constitution | Yes | No | Yes |
| Hard fork | Yes | Yes | Yes |
| Parameter change | Yes | Security parameters only | Yes |
| Treasury withdrawal | Yes | No | Yes |
| Info | Yes | Yes | Yes |

The table is to be checked against the ledger rules for the live protocol version before the build (section 11).

### 7.2 Three ways to sign, in this order

| # | Method | Offered | Used for |
|---|---|---|---|
| 1 | **Cardano Signer**, the default | Always | Sign-in and votes |
| 2 | Browser wallet | Only when the connected wallet holds the needed key; checked again after the wallet returns, as in spec 24 section 12 | Sign-in and votes |
| 3 | `cardano-cli` witness file | Always, under "Other ways to sign" | Votes only |

The method chosen at sign-in is preselected when voting and can be changed per ballot. The same three are offered to a DRep who signed in with Cardano Signer; for a DRep who signed in with a browser wallet, the wallet stays the default (section 4).

### 7.3 Sign-in

Two roles are added to `POST /auth/governance/challenge`: `spo` (credential: the pool id) and `committee` (credential: the hot credential). The page shows the challenge and the exact Cardano Signer command; the person runs it where the pool's cold key or the member's hot key is kept and pastes back the signature and the public key. The server checks the signature, and that the public key hashes to the pool id or the hot credential. Today's Cardano Signer sign-in binds a stake or DRep address inside the signed message; for these keys the binding is the key hash (section 11, R4).

Eligibility is re-read on every request: the pool is registered and not retired; the hot credential is authorised by a current, unexpired, unresigned committee member.

A person can hold several roles. The account menu lists each verified role; the Voting Center shows one at a time with a switch, and each has its own ballot. Under the page title of every Voting Center screen a line names the role in use: "Voting as Baobab Stake Pool (BAOB) · stake pool" (D16).

### 7.4 Signing a vote

The ballot's last step, for each transaction:

1. **Cardano Signer.** The page shows the transaction's hash and a ready-to-paste command that signs that hash. The voter pastes back the signature and the public key. With several transactions, all hashes and commands are on one page and all signatures are pasted before anything is sent, so "sign all" holds here too.
2. **See what you sign.** A bare hash says nothing about its content. Beside each hash the page lists the transaction's votes in words and offers the transaction file, with the command that recomputes its hash, so the voter can confirm offline that the hash is this transaction.
3. **`cardano-cli`.** Under "Other ways to sign": download one file per transaction in the format `cardano-cli` reads, make a witness, upload the witness file.
4. **Check.** Whatever the method, the signature is verified against the transaction's body hash and the role's key before it is stored. A wrong or mismatched one is refused with the reason, and nothing is sent. 1694.io assembles the witness; the voter never builds a signed transaction.
5. **Send.** When a transaction has every signature it needs, it is sent, and section 5 applies.

The page can be closed while the voter signs elsewhere; the transactions are kept on 1694.io with their ids, as in spec 24 section 6.3. Validity is longer than for a wallet-signed transaction, by the rule of spec 24 section 5.3, and never beyond the earliest close among its actions. The page shows the time left.

A committee hot credential that is a script (several signers) uses spec 24's collection page, with the committee voter in place of the DRep and the same three methods for each signer. Section 7.7 covers everything that comes before the signatures.

### 7.5 Survey answer and sentiment

**The survey answer.** A pool's or committee member's vote carries their answer to the action's survey in the same transaction, exactly as a DRep's does (spec 19, section 6): one label 17 payload, role Stake pool or Committee member, the same choice and the same rationale. "Also answer the action's survey with the same choice" is ticked by default and can be unticked per vote. It needs no extra signature: for a linked survey the vote itself is the proof; for a pinned survey or our own, the cold or hot key's hash is added to the required signers, and the vote already needs that signature.

**Which survey.** The rule of spec 19 section 4 applies with the voter's role in place of DRep. Our own surveys admit four roles from this release: DRep, Stake pool, Committee member and Stakeholder. When the action's survey does not admit the voter's role, they answer ours, and the page says which survey the answer went to. For actions that are live at release with one of our earlier two-role surveys, a second survey of ours is published once for the two new roles.

**Review API.** `POST /voting-center/role-votes/plan` takes `includeSurvey` per vote (defaults to true). Each returned vote has `surveyStatus` (`included`, `opted_out`, or `unavailable`) and `survey` (the transaction hash, index and source, or `null`). When building, echo `survey` on each vote, but not `surveyStatus`. A changed target returns `vote_survey_changed` (409): get and show a fresh plan before building again. The build response echoes the destination. The role-vote dialog should distinguish opt-out from the D13 unavailable notice rather than treating both as missing data.

**A pool's sentiment panel.** The same panel as a DRep's (spec 20, section 7), measured on the pool's delegators who may signal: answers from stake credentials delegated to that pool and to a DRep, by headcount and by stake, against those delegators and their stake, live while the survey is open and the snapshot at its end epoch after. Under the base line the panel says how many of the pool's delegators are left out and why: "312 of your pool's 1,204 delegators are not delegated to a DRep and cannot signal". Participation, the confidence label, the three flags and the trend follow spec 20 section 7.1 unchanged, with "delegators to your pool" in the words. A delegator who moves pool takes their signal with them, as with DReps.

A delegator signals once. The one answer counts in their DRep's panel and in their pool's panel. Who may signal does not change: the wallet must be delegated to a DRep (D10). A wallet delegated to a pool but to no DRep is refused on the signal screen as today, with the reason and a link to choose a DRep. When the wallet is also delegated to a pool, the screen names both: "Your signal is shown to your DRep, Ada Pool Party, and your pool, PARTY". Under the choice the screen says: "You answer once per action. The one answer counts for your DRep, for your pool and in network sentiment." The option for a note to the DRep only adds: "Your pool, PARTY, sees your answer and not this note." (D16)

A pool reads public notes in the panel's notes list. Private notes are not shown or counted for the pool; the panel says "3 private notes were sent to DReps only" so the figure is not hidden (D11).

**A committee member's sentiment.** A committee member has no delegators, so they have no panel of their own. They read network sentiment (section 7.6), which every role sees.

**States.** For a pool's panel: loading; no answers yet ("None of the 892 delegators to your pool who may signal has signalled yet"); results unavailable.

**When the pool cannot answer the survey (D13).** The panel depends on the delegators' answers, not on the pool's. Whenever a survey matching the action exists, the panel is shown with whatever answers the pool's delegators have given to it, or the no-answers message when there are none, even if that survey does not admit pools and ours for pools is not published yet. In that case the vote dialog leaves out the pool's own survey answer and says "This action's survey does not take answers from stake pools yet. Your vote is sent without a survey answer." The panel is absent only when no survey matches the action at all.

**Still DRep-only.** The match panel, the directory Match column, alignment figures, replies to delegators and the note key. Rationale drafting and publishing, and the constitutionality checklist, work for all three roles.

### 7.6 Network sentiment, the third signal

On a single action, a voter of any role reads three signals, in this order:

| # | Signal | What it is | Who sees it |
|---|---|---|---|
| 1 | Your delegators | The sentiment panel of spec 20 section 7, on the DRep's or the pool's own delegators | DReps and pools |
| 2 | Voting bodies' votes | The live tally of votes cast by DReps, pools and the committee, showing only the bodies that vote on this type of action | Everyone |
| 3 | Network sentiment | Every delegator's signal on this action, across the whole network | Everyone |

**What is counted.** A wallet signals once per action. That one response is read in three places: its DRep's panel, its pool's panel, and network sentiment. In network sentiment each stake credential counts once, however many panels its response appears in and whichever DRep and pool it is delegated to (settled 10 December 2026). Only Stakeholder answers are counted: the voting bodies' own survey answers are left out, because their votes are signal 2. Private notes' choices are counted like any other; their text is not shown.

**What the panel shows.** The same parts as the delegator panel, on the network: each choice by headcount and by stake (stake under the label "1694.io weighting, stake at epoch N"); participation, as signals against all credentials delegated to a DRep and their stake; the confidence label; the flags; the trend. Live while the survey is open, the snapshot at its end epoch after.

**Measured among.** Every sentiment panel, the DRep's of spec 20 included, opens with one line naming its base in bold: "Measured among **412 delegators to you**", "Measured among **892 delegators to your pool who may signal**", "Measured among **1,318,200 wallets that may signal**".

**Voting bodies' votes** is a section of its own on action review, headed so, with one row per body that votes on this type of action, in the sentence-and-bar form of the public action page. Spec 20's action block showed DReps only.

**Rules.** Those of spec 20 section 7.1, applied to the network aggregate:

| Rule | On the network |
|---|---|
| Confidence | The same thresholds, against all credentials delegated to a DRep. Accepted as decided, 10 December 2026. See R11: with the whole network as the base, the label will read "Low confidence" for most actions |
| F1. Large holders and headcount disagree | Unchanged |
| F2. Too close to call | Unchanged |
| F3. Your vote differs | "Your vote differs from the network": the signed-in voter's vote on chain is not the network's leading choice by headcount, and F2 is not raised. Not shown to someone who has no vote on the action |

**Where.** On action review in the Voting Center, for all three roles, directly after the voting bodies' tally. On the public action page it is a card of its own directly after the Votes card in the main column, without F3 for visitors (confirmed 10 December 2026). It is not repeated per row in the queue or the ballot.

**Layout.** At 1280 px the left column runs action, voting bodies' votes, your delegators, network sentiment, beside the "Your vote" column. At 1536 px the middle column holds your delegators then network sentiment. A committee member has network sentiment alone in that place. Below 1024 px the order is action, your delegators, voting bodies' votes, network sentiment, your vote. The two sentiment panels use the same parts and differ in their heading and "Measured among" line, so they cannot be mistaken for each other (D16).

**Not counted.** Under the panel, one line says what is left out and how many: wallets that signalled but are not delegated to a DRep, and the voting bodies' own survey answers (D16).

**Notes.** Public notes from the whole network are listed under the panel, newest first, 20 at a time, with the same Hide and Report links.

**States.** Loading; no one has signalled yet ("No one has signalled on this action yet", no label, flag or trend); results unavailable; the survey closed (snapshot, with its epoch).

### 7.7 Committee members that are a group

On chain the committee does not vote as one body. Each member casts their own vote with their own hot credential, and the tally counts members. A member can still be a group: an organisation whose hot credential is a script that several people must sign, or one key held by one person on behalf of a team. Those members work as a team here, by [spec 24](24-voting-center-team-and-script-dreps.md), with "committee member" where it says "DRep".

**Three kinds**, read from the chain (the hot credential's type and its script), never pasted by the team:

| Kind | Its vote is signed by | Drawn as |
|---|---|---|
| Native script | Enough of the script's keys to satisfy it, for example any 3 of 5 | The team screens with the script's rule |
| Plutus script | Whatever the script checks, through a redeemer 1694.io adds | Spec 24 section 7's set-up and test, for a committee vote |
| Key with a team | Its one hot key, held by one person | The same screens with "Votes need the hot key" and one signer |

**What is reused unchanged from spec 24:** the roles Drafter, Approver and Signer (section 3.2); joining, invitations, leaving and the history (3.3); the approval rule (3.4); a draft's way to a vote and the Team status column (section 4); the team draft kept on 1694.io with its versions and the constitutionality checklist saved with it (4.1); building the transaction, expiry and several votes (section 5); collecting signatures and its states (section 6).

**What differs for a committee member:**

- **Signers** join by proving one of the script's keys, by the three methods of section 7.2 in that order: Cardano Signer, a browser wallet that holds the key, or `cardano-cli`. With `cardano-cli` the signer downloads a proof transaction body that carries the challenge and can never be sent, makes a witness for it, and uploads the witness (D17). This is the one place `cardano-cli` is used outside a vote.
- **Each signer signs** by the same three methods on the collection page (section 7.4).
- **The team belongs to the member's cold credential**, not the hot one. When the member authorises a new hot credential, the team, its drafters, approvers, drafts and history stay; the signers are read again from the new credential, and a transaction being signed under the old one is discarded with a line saying why. A signer whose key is not in the new credential keeps any other role they hold, approved drafts stay approved, and the holder of a new key is listed as not joined until they prove it (D17).
- **No team note key.** A committee member receives no private notes (section 7.5), so spec 24 section 8 does not apply.
- **Sentiment** is network sentiment (section 7.6), read by every member of the team.
- **Survey answer** follows spec 24 section 3.1: a native script proves it by its required signers or by the vote; a Plutus script only by the vote, on a survey the action links.
- **A member who can no longer vote** (term expired, resigned, removed, or no hot credential authorised) keeps the team and its history read-only, with the reason and the date, as spec 24's "a script that can no longer vote".
- **The ballot** of a team holds approved drafts only. "Sign all" opens the collection page for every transaction of the ballot at once; each signer signs all of them in one visit. On an approved draft the Team vote card leads with **Add to the team's ballot**; **Build the transaction**, for that vote alone, is the second choice. The queue shows "In the team's ballot" or "Not in the ballot yet" under Approved. "Sign all" publishes the rationales and builds the transactions at that moment, and each transaction is sent as soon as it has its signatures, without waiting for the others (D17).

**Committee members' votes.** On action review, for a signed-in committee member or a member of a committee team, a list under the voting bodies' tally: every seated member, by name where 1694.io has one and by credential otherwise, with their vote (Yes, No, Abstain, or "Not voted yet"), the date, and a link to their rationale; above it "4 of 7 members have voted" and the threshold for this action type. The signed-in member's own row is marked "You" or "Your team". States: loading; no member has voted yet; the committee is below its minimum size; unavailable. It shows only what is on chain; another team's drafts are never shown. The signed-in member's own row comes first. Under the count a line gives the split, "3 Yes · 1 No · 0 Abstain". The threshold reads in words, for example "Two thirds of the members must vote Yes. A member who has not voted counts as No. This action needs 5 Yes votes" (D17; see R16).

**Stake pools** are not given teams here. A pool's vote is always signed by its one cold key.

## 8. DRep registration on 1694.io

### 8.1 Entry points

"Register as a DRep" replaces every "Register on GovTool" link: About DReps, the not-registered notice on profile ownership, the home panel "Are you a DRep?", and the Voting Center's "Not a DRep" screen.

### 8.2 The flow

One page, `/[locale]/dreps/register`, four steps:

1. **Wallet.** The wallet must be connected, on the right network, and able to sign with a DRep key (CIP-95). If it cannot: "This wallet cannot register a DRep", with what to look for. If the DRep key is already registered: "This wallet is already registered as a DRep", with links to the profile and the Voting Center.
2. **What it means.** The deposit, read live from the protocol parameters (₳ 500 today), stated as returned on retirement. That registration is public and permanent on chain. That a DRep who does not vote becomes inactive.
3. **Profile, optional.** Name, objectives, motivations, qualifications, links, by the form of spec 06. It can be skipped; a registration without metadata is valid. If filled, the file is published and hashed by the existing flow before the transaction is built.
4. **Review and sign.** The DRep ID, the deposit, the fee, the network, the metadata address if any. One transaction, one signature. Outcomes and words as in spec 20 section 10.

After confirmation: "You are registered as a DRep", the DRep ID, then "Claim your profile" and "Open the Voting Center". The Voting Center role is not granted by registering; the person signs in to it as usual.

### 8.3 Update and retire

- **Update** is the existing metadata flow (`drepUpdateCertificate`); nothing changes but its entry from the new page.
- **Retire** is on the owner's profile settings: it states that the deposit is returned to the wallet's reward account, that delegators' stake stops counting, and that votes already cast stay on chain. It needs the DRep ID typed to confirm. (`drepDeregistrationCertificate` exists; no screen uses it for retirement today.)

### 8.4 States

Wallet not connected; wrong network; no DRep key support; already registered; retired (can register again); not enough ada for deposit and fee; metadata could not be published; each signing outcome; confirmed.

## 9. Words about GovTool

Removed or rewritten, in all six catalogs:

| Key | Today | After |
|---|---|---|
| `governanceReference.govtool.title`, `.body`, `.action` | "Voting happens on GovTool" … "Vote on GovTool" | For a signed-in voter who may vote on the action: "Vote on this action" → the Voting Center. For a voter whose role does not vote on it: section 7.1's line. For everyone else: nothing; the tally stands alone. A signed-in voter's card reads "Vote on this action", or "You voted No on this action" once they have, with "Open in the Voting Center" (D15) |
| `ownerRationale.votingElsewhere` | "Voting happens on GovTool" | Removed; the owner's Votes tab links to the Voting Center |
| `homePanels.govTitle`, `govBody`, `govOpen` | "Registering as a DRep, voting on governance actions and proposal discussion happen on GovTool." | The panel becomes "Take part": Register as a DRep, Open the Voting Center |
| `homePanels.recentBody` | "…Governance actions open on GovTool." | Second sentence removed |
| `preferences.govToolHelp` | "Voting, DRep registration and proposal discussion always open on GovTool, whatever you choose." | "Proposal discussion opens on GovTool, whatever you choose." |
| `learn.aboutDreps.becomeBody`, `.register`, `.govtoolDisclosure` | "Registration happens on GovTool…" | "Register here in a few minutes…" · "Register as a DRep" |
| `ownership.notRegistered.body`, `.register`, `.external` | "Registration happens on GovTool." | "…until the wallet is registered as a DRep." · "Register as a DRep" |

`GovToolCta.tsx` is replaced by a Voting Center call to action. Spec 01's table changes: "Register as a DRep" and "Vote on a governance action" become "On 1694.io".

**GovTool is still named**, because it is still true: proposal discussion and its comments; budget polls that start in GovTool (spec 19 section 10); the GovTool username and sign-in those need; GovTool as one of the external places to view an action; the footer line "Not affiliated with GovTool".

## 10. Requirements the boards cannot show

- The split shown at review is the server's plan and is the split that is signed. A plan older than the latest change to the ballot is never signed.
- No transaction is built over the live maximum size.
- A vote on a closed action is never signed (section 4, step 2).
- A vote appears as "on chain" only from the reader, never from the submit response.
- Role endpoints require the matching role and re-read eligibility; the ballot of one credential is never readable by another.
- An uploaded witness is verified against the body hash and the expected key before it is stored.
- Two tabs: a ballot being signed in one tab is locked in the other, with a line saying so.
- All of section 5's motion is off under the reduced-motion setting, with no loss of content.
- Every new string exists in the six catalogs before release.

## 11. Risks and what is not verified

| # | Risk | Standing |
|---|---|---|
| R1 | Offline signing is slow; pool operators and committee members may not use it | Not tested with any operator or member |
| R2 | Which wallets can sign several transactions in one approval | Not surveyed. The site has only an optional `signTxs` type in `models/wallet.ts` and no call to it. The back-to-back fallback works with every wallet |
| R3 | Section 7.1's table | Checked on 11 December 2026 against cardano-ledger `master` at `4c43974d` (`votingStakePoolThresholdInternal` and `votingCommitteeThresholdInternal` in `Conway/Governance/Internal.hs`; the GOV rule refuses other voters as `DisallowedVoters`): the table matches. A pool may vote on a parameter change only when it touches the security group, which `PParams.hs` defines as the ten parameters `SECURITY_PARAMETERS` lists in `backend/src/governance/governance-tally.ts`. Build: `bodyMayVote` (#645) |
| R4 | Cardano Signer with a pool cold key or committee hot key, for the challenge and for a transaction hash | For a transaction hash, proven offline on 11 December 2026 (#645) with cardano-signer 1.35.0 and cardano-cli 11.7.0.0 and throwaway keys of both types: the commands 1694.io serves for a kept transaction (`cardano-signer sign --data-hex <hash> --secret-key <key> --json`, `cardano-cli conway transaction txid --tx-file <file>`, `cardano-cli conway transaction witness --tx-body-file <file> --signing-key-file <key> --out-file <witness>`) were run verbatim on the served file; `txid` printed the kept hash, and both outputs were accepted and the vote assembled. cardano-cli 11.7 writes the witness as `[vkey, signature]`, older releases as `[0, [vkey, signature]]`; both are read. The public outputs are the fixture `backend/src/voting-center/role-votes/cardano-tools.fixture.json`. The challenge (sign-in, #644) and a vote on chain on Preview are not yet proven |
| R5 | Sponsoring pool and committee transactions raises the platform wallet's spend | No estimate made |
| R6 | A committee member's or pool's vote is high-stakes; a wrong role check would be serious | Covered by re-reading eligibility on every request; needs its own review before Mainnet |
| R7 | The sizes in the prototype | Taken from spec 20's worked example for DReps and reused for pools and committee members; not measured for those roles |
| R8 | A pool's panel leaves out its delegators who have no DRep, so it can look thin for a pool whose delegators mostly have not chosen one | Accepted with D10. The panel states how many are left out |
| R9 | A second survey of ours for actions live at release splits answers across two surveys for those actions | Accepted for the changeover only; the page names the survey each answer came from |
| R10 | The survey role numbers for Stake pool and Committee member, and that a pool cold key or committee hot key hash is accepted as the proof | Read from the survey index spec (#574), which already decides these roles; not tried on Preview |
| R11 | Network confidence will read "Low" almost always, because 10% of every wallet that may signal is a very high bar | The rule is applied as decided. A network threshold of its own may be wanted once real participation is seen |
| R12 | One aggregate over every signalling credential per action, live, is a heavier read than a per-DRep panel | Not measured; needs a stored aggregate rather than a count on request |
| R13 | Voting with a committee hot credential that is a Plutus script, through a redeemer 1694.io adds | Assumed to work as for a Plutus script DRep (spec 24, section 7); not built or tried for a committee vote |
| R14 | Binding a team to the cold credential so it survives a change of hot credential | A proposal of this spec; the role sign-in proves the hot credential, so the link from hot to cold must be re-read from the chain on every request |
| R15 | Names for committee members | 1694.io has no confirmed source of names for every seated member; the list falls back to the credential |
| R11 | Signing a bare transaction hash is blind signing | Reduced by section 7.4 step 2; a voter who skips that step trusts 1694.io for what the hash contains |
| R16 | The threshold wording says a committee member who has not voted counts as No | Approved as wording; not checked against the ledger specification. Check before it is built |

The prototype was run in a headless browser at 375 and 1280 px: eight votes split 5 and 3 (15,902 and 9,478 bytes), sign all, decline the second, sign it again, eight votes on chain, no script errors, no sideways scrolling. It was not checked with a screen reader, on a real phone, or in Firefox or Safari.

## 12. Next steps, after this spec is approved

Historical work list from the original draft; this table does not track ticket or release status.

| # | Kind | Ticket |
|---|---|---|
| 1 | Design | UI/UX: draw the ballot (docked bar, sheet, column), the transaction bar, signing all, the on-chain sequence, in every state, width, theme and language |
| 2 | Design | UI/UX: draw DRep registration, update entry and retirement |
| 3 | Design | UI/UX: draw pool and committee sign-in, their queue, their sentiment panels, the signing page with its three methods, and the changed delegator signal screen, and committee teams with the committee members' votes list |
| 4 | Build | Ballot: persistent, server-stored, with the transaction bar on the server's plan |
| 5 | Build | Build all, check, sign all (one approval or back to back), send all; independent inputs |
| 6 | Build | On-chain sequence with motion and its reduced-motion form |
| 7 | API | `spo` and `committee` roles: challenge, proof, eligibility |
| 8 | API | Plan and build votes for pool and committee voters; store transactions; verify a Cardano Signer signature or an uploaded witness and assemble the witness |
| 9 | Build | Pool and committee queue and the signing page with its three methods, also for DReps signed in with Cardano Signer |
| 9a | API | Our own surveys admit four roles; one-off second survey for actions live at release; survey answer in pool and committee vote transactions |
| 9b | API | Sentiment for a pool from its delegators; the network aggregate per action with label, flags and trend, stored and kept live |
| 9c | Build | Sentiment panel for pools; network sentiment panel on action review for all roles and on the public action page |
| 9d | Build | Delegator signal: name the pool as well as the DRep. Who may signal is unchanged |
| 9e | API and build | Teams for committee members on spec 24: the three kinds, roles, drafts, approval, signature collection, bound to the cold credential |
| 9f | Build | Committee members' votes list on action review |
| 10 | Build | DRep registration page and `drepRegistrationCertificate` |
| 11 | Build | DRep retirement |
| 12 | Build | Remove and rewrite the GovTool wording in six catalogs; replace `GovToolCta` |
| 13 | Docs | Amend specs 01, 19, 20 and 21 and the role sign-in spec to point here |


## 13. Penpot board coverage

Each row links to the 1280 px light board. English families have 375, 768, 1280 and 1536 px boards in both themes. **Yes** in the Localised column means the family also has German, Japanese, Swahili, Vietnamese and Chinese at 375 and 1280 px in light. Section 13 checks the named board inventory, exact families, measured widths, themes and locales, sample-data and layout-only translation notes, selected copy, and prototype destinations. Link resolution is not an interactive prototype test.

### Shared copy and ownership

| Overlap | Contract |
|---|---|
| Vote panel and dialog (38, 40, 41) | **Your vote** is the panel. **Vote now** takes one vote out through the **Review your vote** dialog without changing other ballot entries. For a pool or committee member, **Continue to signing** leads to the signing methods, not directly to submission. The review names the active role, applicable survey destination or reason for omission, and fee choice. File 41 owns the role review states; file 40 owns signing; file 38 owns the DRep flow and ballot. |
| Public action voter card (39, 41) | **Vote on this action** before voting, **You voted No on this action** (with the actual choice) after voting. In either state, **Open in the Voting Center** is the link. An ineligible signed-in role gets the reason, not the action link; a visitor gets neither. File 41 owns the sentiment panel and both eligible card states. |
| DRep refusal (39) and role choice (40) | **This wallet is not a registered DRep** only refuses the DRep role. Offer **Register as a DRep** or go back to choose another role. No new role inherits the refused DRep identity or its ballot. File 40 owns role choice and proof. |
| Ballot (38, 40, 41) | **Your ballot**, **In your ballot**, **Vote now** and **Sign all** have the file 38 meanings; role examples use the same persistent ballot, separate per verified role. File 40’s **The team’s ballot** is the approved-drafts exception in section 7.7. File 41’s vote-panel copy is not a separate ballot flow. |

For live read-back, save the Penpot `get-page` JSON (with the file and page IDs from the corresponding board link) and run `python3 docs/specs/ui-ux/checks/spec25_boards.py <38|39|40|41> <page.json[.gz]>`. The checker reads the board families and locale coverage below as the inventory contract. Do not copy credentials into snapshots or the repository.

**Reconciliation status (#658):** live read-back confirmed the shorter, numbered 375 px ballot summary on the English queue, review and rationale boards (38), the eligible voter card and DRep refusal copy (39), and the stronger disabled-label foreground for the expired challenge boards (40). Outstanding: native German register review and terminology pass, rendering the compact label and checking the Chinese glyphs in file 38, placing the late English rows above the language rows in file 41, and exercising the four interactive prototypes. The file 39 role-choice copy is not evidence that navigation between files works.

### 38 Ballot and signing

| Board family (1280 px light) | Localised |
|---|---|
| [Voting Center: ballot, one transaction](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=bc6a0f7d-fc66-5586-b78c-07213a4fc217) | No |
| [Voting Center: ballot, two transactions](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=3715f467-09fa-5cd9-895f-f486d3a6c250) | Yes |
| [Voting Center: ballot empty](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=c3dd064b-1c5b-5b77-9af0-6754fbd9cea7) | No |
| [Voting Center: ballot loading](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=b8edcd31-2cb1-56de-b2f1-75e2a67bebfb) | No |
| [Ballot sheet: one transaction](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=1e2a0b4e-356b-565b-b8b0-09094def4aae) | No |
| [Ballot sheet: two transactions](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=237bef45-48a5-5b67-ba2b-874455b81a7f) | Yes |
| [Action review: in your ballot](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=4ff1670a-954e-56e9-b23f-eabab6106505) | Yes |
| [Action review: no choice yet, ballot empty](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=0abe0e52-e65a-593d-bfa8-0be6d93e03e6) | No |
| [Rationale: ballot bar](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=efedaf04-9ec9-5634-9934-14edfc053463) | Yes |
| [Vote now: review](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=2bbac466-639b-5cdf-8943-a2595ea19124) | Yes |
| [Vote now: confirmed](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=d9fd45a0-ec4d-5329-a2dd-318cde8e798a) | No |
| [Ballot: the second transaction appears](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=de13859a-8ed0-559d-994f-0fe65a05032c) | No |
| [Ballot: plan unavailable](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=ffc5d4c2-f9ce-53e6-8d0a-67d5970c43ed) | No |
| [Ballot: an action left the ballot](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=d310d640-3e6f-54d6-96e4-4332c3be72f8) | No |
| [Ballot: building the transactions](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=57c50e50-05b0-550f-8fd2-391f6795aef5) | No |
| [Ballot: checking the actions](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=29d89ab9-2e36-59e7-8ccf-1f4b8d8e36c0) | No |
| [Ballot: a vote removed at the check](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=814805e3-6593-59fc-8fe8-b01ee3d346d7) | No |
| [Ballot: signing, one approval](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=7b71d5f3-9a72-5f89-b38c-044e44847992) | Yes |
| [Ballot: signing, back to back](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=d1b1df1e-888f-5674-b997-d3066599ba6e) | No |
| [Ballot: sending](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=120dc2d2-1450-528c-81aa-0d1303a64f02) | No |
| [Ballot: transaction 2 waits for transaction 1](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=7719edfa-8dd1-584f-aef2-416970c92cda) | No |
| [Ballot: second transaction declined](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=d9acea8c-edc1-5636-b4b1-b625fe25db83) | No |
| [Ballot: not accepted by the network](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=5c8329f9-3c84-5810-92da-28931c12b19d) | No |
| [Ballot: not confirmed in time](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=a9946eec-37c1-5b9a-98cb-7e0503300ce4) | No |
| [Ballot: being signed in another tab](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=a3c0f4b3-c627-5719-933b-f34f2d93a4ee) | No |
| [Ballot: back after leaving](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=2d5fd1ac-7b28-5b8c-996c-7c68f39e908c) | No |
| [On chain: the block card appears](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=5714d6fb-3a68-534c-9a9e-2590d9d335ab) | No |
| [On chain: votes travelling](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=5dd7b00b-8ad6-5698-b490-ecc64b5cd72d) | No |
| [On chain: transaction 1 landed](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=92b2304d-333d-5a3f-b5c0-2aa059173bdf) | Yes |
| [On chain: reduced motion](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=5cd22d24-e9a5-5ce9-91ab-0566cf971a25) | No |
| [Action review: tally pending](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=6ce59215-79aa-57d7-bffc-290aba9a641f) | No |
| [Ballot: all confirmed](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=57efcd52-bf0d-5200-94f4-229c1d6d31f3) | Yes |
| [Ballot: fees, some sponsored](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=1fafe999-60e9-517b-a9b9-be9a01178fa5) | No |
| [Ballot: fees, sponsored transactions used up, with a donation](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=040dd61b-157d-8025-8009-139f8de2bffa&page-id=0498cfb8-a3e7-53ae-8df1-d511e0a0ee2d&board-id=c3d940b4-3453-5058-8329-9292e6fd0753) | No |

### 39 DRep registration and GovTool wording

| Board family (1280 px light) | Localised |
|---|---|
| [Register: wallet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=1d4d5d24-af93-5a37-93e7-5abca4720601) | Yes |
| [Register: checking the wallet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=254e4f7a-5268-55da-92ff-9615d7b06adc) | No |
| [Register: wallet not connected](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=8c0f03cf-be68-5073-b043-12a99b958ed8) | No |
| [Register: wrong network](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=9c3ce6ab-ba21-5e6a-8458-1e24ee70034a) | No |
| [Register: wallet cannot register a DRep](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=b9875822-356d-5d5f-a0dd-2ff6a64d9016) | No |
| [Register: already registered](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=bbb3c6b1-7453-562b-83c8-828e757889da) | No |
| [Register: retired, can register again](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=3486606b-6ec2-5771-b16c-ece3f7ae9277) | No |
| [Register: what it means](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=4f3476cb-6931-5895-b3e6-bb511e465174) | Yes |
| [Register: reading the deposit](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=848e7d5e-b195-5693-86bc-7ab96f62edf6) | No |
| [Register: deposit could not be read](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=2f897004-253a-5e39-abae-b9b716b9e7c3) | No |
| [Register: not enough ada](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=8467b27e-b919-5bd9-9419-dfc57fb49fe1) | No |
| [Register: profile](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=923ab6d1-173e-5e77-b4f7-6c68b11f55d5) | Yes |
| [Register: profile, nothing filled in](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=46599f50-081a-521f-a91f-d5cc50a36f35) | No |
| [Register: profile, validation errors](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=c719a8a3-86df-53ee-b314-3baf222315b0) | No |
| [Register: review and sign](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=2ac8aee3-c5d7-5cab-b75a-2d8644abe718) | Yes |
| [Register: review, no profile](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=b679771e-3e54-59f5-a53d-f422c776572e) | No |
| [Register: publishing the profile](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=f1ed9e23-734e-5347-861e-2deaef4e0662) | No |
| [Register: profile could not be published](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=c37134a3-a875-5e5e-a02a-1112f6750fc3) | No |
| [Register: not enough ada at review](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=8fea8d4a-b425-55b8-8f02-82acedf5c800) | No |
| [Register: preparing](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=f0e5e06c-9c57-5388-81e7-507479913c5c) | No |
| [Register: waiting for the wallet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=77d04328-7703-5d81-977b-7abe15df62d4) | No |
| [Register: declined in the wallet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=f3089514-c8af-577e-8f83-2b4043539231) | No |
| [Register: could not be signed](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=7b8baa37-0641-5933-b665-db1035bd05e1) | No |
| [Register: not accepted by the network](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=08dd20ca-4a5b-57f0-a678-a153a2a522f5) | No |
| [Register: submitted](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=75acada0-06b1-5519-88d1-eb88e705281e) | No |
| [Register: not confirmed in time](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=a72ff673-fb5b-58c9-8cd8-c97a1720d6eb) | No |
| [Register: registered](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=ada8c2d4-528f-57ad-b032-b1559f65c402) | Yes |
| [Profile settings](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=50cb740b-1215-5f68-b271-74e7d4251426) | Yes |
| [Profile settings: retired](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=cd85272c-96e0-508a-ae28-6a9beb2b9f06) | No |
| [Retire: confirm](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=8c202d58-0a22-5ea4-9a65-2fd2507d862a) | Yes |
| [Retire: DRep ID typed](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=52f06330-a0ec-5229-afa1-f46cb7435483) | No |
| [Retire: DRep ID does not match](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=0d66215a-54ac-57cd-a042-13ecf58964c4) | No |
| [Retire: preparing](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=2ecec403-f665-5681-9e61-7c0754eaec73) | No |
| [Retire: waiting for the wallet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=19620763-859f-5db6-99a7-b67fd1c5b28f) | No |
| [Retire: declined in the wallet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=6d3eef92-bec3-53e2-be5d-4650751b2ba4) | No |
| [Retire: could not be signed](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=5429bc08-c655-5041-86d2-0fea7c1ad9fa) | No |
| [Retire: not accepted by the network](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=bd5b3f66-7e90-5951-b8c8-a18ad45d2cee) | No |
| [Retire: not the DRep key](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=408ea713-6aee-5c25-874c-8d8e34552ad3) | No |
| [Retire: submitted](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=57374d49-33ac-5bb7-a321-69b04d722d70) | No |
| [Retire: not confirmed in time](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=eba839c5-d616-5c59-8d84-5e4028ea98ee) | No |
| [Retire: retired](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=496fe76f-3d00-565d-8542-d92ae7816e06) | No |
| [Home: take part](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=ecb3e162-5df4-5cd4-a76a-833baf290839) | Yes |
| [Action: vote on this action](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=505dded8-fbe0-5426-b0fb-78a8dfd12452) | Yes |
| [Action: your role does not vote on this type](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=b8ede23b-d4a3-5132-ab12-b730911856b6) | No |
| [Action: no call to action](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=25a1ff71-1fb6-5085-bd81-b4be1bedd789) | No |
| [Votes: owner, Voting Center link](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=eb7c926e-da6d-5e9c-9f7a-a86649d7ac03) | Yes |
| [Preferences: GovTool help line](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=8be556ce-ea03-5bbe-b4ed-f8ecfc3d19be) | No |
| [About DReps: register here](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=5227ab61-0782-5016-ade9-4b46d1f9ffb8) | Yes |
| [Not registered as a DRep: register here](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=12297082-07a1-54b7-b2b1-2965ca7d6589) | Yes |
| [Voting Center: not a DRep, register here](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139ced7b7459&page-id=0408ff97-75b8-5c7b-812c-bfd84efd3e57&board-id=ceda3255-a5b9-5ab6-ae00-7018b094ce10) | Yes |

### 40 Voting Center: pools and committee members

| Board family (1280 px light) | Localised |
|---|---|
| [Role sign-in: choose a role](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=3e37ec34-2002-54e3-b30b-914e63804def) | Yes |
| [Role sign-in: stake pool](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=81d08702-e2f0-5f5c-b6ca-b4b0c77502a4) | Yes |
| [Role sign-in: committee member](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=b902cec6-5edc-5c5f-97dc-b02fbdb4ddf8) | No |
| [Role sign-in: browser wallet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=3496ae3f-9b06-5cb0-a293-391049e94fd5) | No |
| [Role sign-in: signature from another key](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=827c700a-9c4a-5d32-8e84-52fa113e94d9) | No |
| [Role sign-in: challenge expired](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=924ab812-0b47-5567-b30f-1a8df98d7b67) | No |
| [Role sign-in: pool retired](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=1d93bffc-a0e3-58b4-87b2-c9447539a35f) | No |
| [Role sign-in: hot credential not authorised](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=2540851d-012a-5477-bea3-3dfc5efca47b) | No |
| [Account menu: several roles](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=1d958cb7-c7c6-516f-8dc6-8eb09353743d) | Yes |
| [Voting Center: switch role](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=053addb9-1235-56af-b03e-d8bcd362451d) | Yes |
| [Voting Center: stake pool queue](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=62fefd6c-d61b-59de-be72-f029f4ec2cd3) | Yes |
| [Voting Center: committee member queue](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=a98202c0-b675-5c36-b315-3175af5acf0f) | No |
| [Voting Center: no action for this role](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=314e2840-90ec-57f7-85d0-106377b7eab2) | No |
| [Action review: a stake pool does not vote on this type](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=11a1efb7-ccb0-573f-80a1-817f95b41fc3) | Yes |
| [Action review: a committee member does not vote on this type](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=c175fa33-ac44-5b76-9a18-20f35b33e515) | No |
| [Your ballot: I pay the fee](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=a90665ea-7797-5b98-a76b-928fb1f27d90) | Yes |
| [Your ballot: I pay the fee, no wallet connected](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=63952254-714d-57b3-acb6-6fb2e59373a6) | No |
| [Sign your votes: Cardano Signer](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=5e136c14-b4e0-552b-b639-b4685ec0ad68) | Yes |
| [Sign your votes: several transactions](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=cbc0e627-4bc4-5710-a2a2-bccc80c372fc) | Yes |
| [Sign your votes: one of two signed](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=05b8e940-6d50-5e20-b40e-8c825e656bf5) | No |
| [Sign your votes: signature refused](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=82845c97-7fff-5c05-8f86-6d031c147cb2) | No |
| [Sign your votes: signed with another key](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=ff448194-df9d-5466-bd4e-d9f39efa0337) | No |
| [Sign your votes: browser wallet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=083e2bfd-5293-5be2-8572-b6321d28a9c3) | No |
| [Sign your votes: waiting for your wallet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=7dafd93b-3230-5da3-acb9-2dde57bef2ed) | No |
| [Sign your votes: the wallet used another key](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=dc9b6ab5-9ab9-5f61-b4aa-3337b2d69a90) | No |
| [Sign your votes: cardano-cli witness file](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=36a1361d-fc05-5da4-bc22-8a3fb9d7acee) | No |
| [Sign your votes: witness refused](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=6c8ef677-54d2-559c-b8dc-d7ec1dd7685b) | No |
| [Sign your votes: reopened](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=6be875bb-331f-55fa-bdc8-f06cfede5d60) | No |
| [Sign your votes: little time left](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=44973804-ac34-5a27-a096-77875d9cf116) | No |
| [Sign your votes: expired](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=9e9986e5-435c-54a1-b13a-f50acb195a54) | No |
| [Sign your votes: all signed, sending](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=3c3128ad-d36f-5b45-852b-cd6e447874aa) | No |
| [Sign your votes: sent](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=62018294-2efd-55d2-842e-1402ccf1ed49) | No |
| [Sign your votes: all on chain](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=8f873586-0a86-50bb-b90e-818d373bc7a2) | No |
| [Sign your votes: loading](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=0b683f09-36b1-55a1-aab8-de7fb3494fd2) | No |
| [Sign your votes: could not load](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=78005e15-9100-535f-b99c-1fafece9bc5d) | No |
| [Sign your votes: open in another tab](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=1ad5ccf9-1ae4-5eeb-8f39-662a0a128355) | No |
| [Sign your votes: a DRep with Cardano Signer](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=37a4e663-1e4b-576b-bafe-34e79ffb3732) | No |
| [Sign your votes: I pay the fee](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=364c67e4-e0e2-5e51-a721-30d845e3db8c) | No |
| [Sign your votes: I pay the fee, wallet signed](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=7b81deac-3350-597e-8dad-5f40a5187aed) | No |
| [Sign your votes: I pay the fee, wallet not connected](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=3a5ec58d-8ffe-52db-80bf-4d2efeb9d92d) | No |
| [Signatures: committee script, your turn](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=3da92601-b3ee-5487-b45c-99956bd7ae0f) | Yes |
| [Signatures: committee script, waiting for the others](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=fb3c1686-0180-534b-81b0-db4a3b0757e8) | No |
| [Signatures: committee script, the builder pays the fee](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=9723a3d7-b2c8-595e-bef6-eab59446e874) | No |
| [Committee team: a native script member](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=828c0309-18fe-5b36-a158-d95abc2314b1) | Yes |
| [Committee team: a Plutus script member](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=a83d3d38-b085-56ee-826f-f81d35ae8973) | No |
| [Committee team: a Plutus script member, tested](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=1b49e2ca-bd94-5b31-a7ff-2bedb0ef50a8) | No |
| [Committee team: a Plutus script 1694.io cannot build for](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=10691b34-dc57-5c0b-a425-f7c8921febc2) | No |
| [Committee team: one hot key with a team](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=3d6d5c10-2fd4-5cc6-890e-815d45218935) | No |
| [Committee team: loading](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=d7e32986-8509-53ba-bad7-495bac58d173) | No |
| [Committee team: could not load](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=758fa2d8-851a-51a2-816d-0157955ecf39) | No |
| [Committee team: not set up yet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=5eb9758f-aea7-5a9c-af6c-95018f9cbfc2) | No |
| [Committee team: not in a team](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=6d352a19-3a82-59b9-8431-17f2cb74d3ad) | No |
| [Committee team: join as a signer with Cardano Signer](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=7c1916ed-f216-5161-8f5a-986fce52d5af) | Yes |
| [Committee team: join as a signer with a browser wallet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=5a7bb09d-75a3-56fb-9fd3-d063395a6d03) | No |
| [Committee team: join as a signer with cardano-cli](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=b15e4816-bf10-54ce-949a-9265ae10300b) | No |
| [Committee team: join, the key is not in the script](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=471c4f60-a4b6-5383-a2ce-94b4b32070c0) | No |
| [Committee team: invite a member](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=448dfc6e-4fd3-5edb-9dcb-08555ff891ec) | No |
| [Committee team: invite, no such handle](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=d5b7fcd3-31ef-5312-9af9-39bc25666a7c) | No |
| [Committee team: invitation](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=fc4dd83e-71d7-5267-ba04-03b8e1123637) | No |
| [Committee team: invitation no longer valid](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=c3fb063e-63b1-5bb7-8f25-b305c8e9e97e) | No |
| [Committee team: remove a member](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=94b39138-cd93-5d8d-93d9-05c26e5ecd4d) | No |
| [Committee team: history](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=bc57cfbe-b750-5d09-9a71-2056455ea23a) | No |
| [Committee team: change the approval rule](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=2670f71f-9049-5b5f-869c-330282baa6fe) | No |
| [Committee team: the hot credential changed](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=298ce455-5709-56df-9c70-14eae3b3fa59) | No |
| [Committee team: signatures discarded, the hot credential changed](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=c72021e7-6f11-564f-81b8-3e0c95d83f0a) | No |
| [Committee team: term expired](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=7a2571df-ed3a-53d9-bf59-931629745478) | Yes |
| [Committee team: resigned](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=b7692022-dc08-5f11-aed4-e64421009fea) | No |
| [Committee team: removed from the committee](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=1edb1c97-f8f0-537e-8bcf-e599b5df80eb) | No |
| [Committee team: no hot credential authorised](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=c19b7d70-a94c-5838-b51d-11f7280e7035) | No |
| [Committee team: queue](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=f0586b05-6370-5ae1-876c-e0754e792acd) | Yes |
| [Committee team review: not started](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=2781c4da-485b-54f8-a261-e35ba473b47c) | No |
| [Committee team review: drafting](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=10ef4dfa-3f99-56c3-840d-fac6e82c0079) | No |
| [Committee team review: waiting for approval](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=75fb19bf-4a95-5b11-abad-3991d512bbcb) | Yes |
| [Committee team review: your own draft](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=d3803d4b-fd17-5a08-b54d-f0a91872fedd) | No |
| [Committee team review: approval could not be saved](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=15f57931-e1a6-5116-b332-cfd9d3ac4a6c) | No |
| [Committee team: ask for changes](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=1b11c797-69fc-5252-81d7-97de7d97c24b) | No |
| [Committee team review: changes asked](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=dd7e91d4-a42d-5b60-b711-5d8c3a0c8841) | No |
| [Committee team review: approved, ready to sign](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=1a236cb0-f712-5824-9dea-3692cebd2022) | No |
| [Committee team: edit an approved draft](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=e2f4de7e-d443-5386-998c-c334a934dac3) | No |
| [Committee team review: signing](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=4f144178-6e19-570d-bfbe-2cdc0adc81f4) | No |
| [Committee team review: voted](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=ab1c9d30-a06a-5e13-8250-d8d41270f371) | No |
| [Committee team rationale: team draft](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=4e83b2d8-ad0b-58ce-bd8b-dce20cd1b741) | No |
| [Committee team rationale: team draft could not be saved](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=f8e6700b-e987-56d7-9d3c-ee4e339dfd25) | No |
| [Committee team rationale: a newer version was saved](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=9eee14f2-bebd-58cf-881a-f9ed26662558) | No |
| [Committee team: build the transaction](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=f965ae5b-ee54-5db5-99c4-6b1b02a1d2c1) | Yes |
| [Committee team: build the transaction, Plutus script](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=bb3214e8-d140-599e-8c4d-e9c389f5d2aa) | No |
| [Committee team: build the transaction, could not build](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=0c5cfcd7-04ec-5981-8bdc-6b75e8fd17a6) | No |
| [Committee team: ballot of approved drafts](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=bc58845c-162c-5e61-a6b0-11c9f884a63d) | Yes |
| [Committee team: sign all, every transaction](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=0fefb086-74dd-5634-8523-ae998b816e49) | No |
| [Committee members’ votes: a member signed in alone](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=0e32ee86-d9e6-5742-9a06-3f27a770d76e) | Yes |
| [Committee members’ votes: loading](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=70881d4a-2da8-5a5d-bc20-1e5b62c34822) | No |
| [Committee members’ votes: no member has voted yet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=c3635ab7-4362-516b-bb4d-4b74ecfba540) | No |
| [Committee members’ votes: the committee is below its minimum size](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=f193fc40-24f3-54ad-8494-23e753edbde9) | No |
| [Committee members’ votes: unavailable](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-139a56c6a45c&page-id=f2b5cf2d-31f8-5998-9930-0aa71aab67d3&board-id=baf8ee4a-a035-569a-a596-0bc12267ef1c) | No |

### 41 Voting Center: pool and network sentiment

| Board family (1280 px light) | Localised |
|---|---|
| [Vote: confirmed, stake pool](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=7a65d8c9-bef7-543c-903d-b78c121fba3e) | No |
| [Action review, DRep: the three signals](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=7ee6b30f-ddc1-5e4a-af3f-19b65ab87dd6) | Yes |
| [Action review, DRep: vote differs from the network](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=9499ecf0-8e12-5e01-873f-8f6e5d4d6872) | No |
| [Action review, DRep: network sentiment could not load](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=6e9987be-0b94-56d1-a276-1088f8578c48) | No |
| [Action review, stake pool](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=01792712-b42b-5a55-aaf8-215f28fa27f5) | Yes |
| [Action review, stake pool: loading](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=ba4cd23f-1063-5ca7-b701-06b7bd1a140e) | No |
| [Action review, stake pool: no signals yet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=3b6f203e-17c0-5232-8d02-51c26b1d2a8c) | No |
| [Action review, stake pool: signals could not load](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=bf5719b2-724c-5f42-8841-de9d1c24dc28) | No |
| [Action review, stake pool: large holders and headcount disagree](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=136a3970-f0d7-5e22-97cc-f0dd2ca5d6ec) | No |
| [Action review, stake pool: too close to call](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=544bff24-a9cc-5c2b-8375-346d4ec0e003) | No |
| [Action review, stake pool: voted, differs from delegators](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=9b20ac1f-25ef-5a0c-9e3e-5a0be589cc01) | No |
| [Action review, stake pool: survey closed](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=eab8c58a-a5a9-5920-bd55-633c29d2aa82) | No |
| [Action review, committee member](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=31e88611-d630-566f-92e6-24e8287ef3dd) | Yes |
| [Action review, committee member: loading](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=1b2e76b7-2dd3-5671-a144-4d4d77129809) | No |
| [Action review, committee member: no one has signalled](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=8d64b8b0-445c-50af-82df-ccbc880a7929) | No |
| [Action review, committee member: network sentiment could not load](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=dbb7a076-beb1-5e59-82b6-891639fac1a1) | No |
| [Action review, committee member: survey closed](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=e6fbc23c-ceb2-5e78-9705-98938086de66) | No |
| [Action review, committee member: too close to call](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=cd48ff98-645c-5a15-8b14-03a27cfb1fdf) | No |
| [Action review, committee member: vote differs from the network](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=78143a2a-f9ea-5cb2-8588-b25fa1305982) | No |
| [Action review, committee member: medium confidence](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=dc78806f-1d81-5a6f-a4fd-c29710c2d9d0) | No |
| [Public action: network sentiment, visitor](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=db45a9a5-5397-52ba-a9f0-d30eea2e2f0a) | Yes |
| [Public action: signed-in voter, vote differs from the network](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=5ba26561-69e9-548a-b978-3c4423da8d7f) | No |
| [Public action: signed-in voter who has not voted](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=5233e59f-a071-5bce-9685-f52323e7acea) | No |
| [Public action: no one has signalled](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=9a6289e6-3173-520c-bdda-cc9c3095a709) | No |
| [Public action: network sentiment loading](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=14bb71ae-41d0-51ee-8c20-9fae5271753a) | No |
| [Public action: network sentiment could not load](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=a988e530-4b0a-529e-98da-61b83b20ff03) | No |
| [Signal: DRep and pool named](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=5d721190-1886-5f0a-b779-c4f8568d068b) | Yes |
| [Signal: DRep named, wallet not staked with a pool](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=81912129-54a2-51f4-b8e1-64ba751c874e) | No |
| [Signal: no DRep delegation, staked with a pool](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=b96ef889-d1b5-5f73-90a0-006a7d70822e) | No |
| [Signal: note for your DRep only, pool named](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=95205440-3c21-55de-bda6-46461fb2d71b) | No |
| [Signal: answers counted, DRep and pool named](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=ce4681bc-b695-5fc0-8ed3-df540d6de469) | No |
| [Signal: confirmed, DRep and pool named](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=5ed4a673-ce42-5a55-97b1-af47e6ea24f0) | No |
| [Vote: review, stake pool](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=265534e7-f86a-5aa0-88ba-3c362476f687) | Yes |
| [Vote: review, committee member](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=254f7d4c-4c70-52f5-b9a7-35b9409b3c16) | No |
| [Vote: review, stake pool, the action’s survey does not admit pools](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=d39ac773-a7d1-5b12-b8df-e4d3101cc75b) | No |
| [Vote: review, committee member, second 1694.io survey](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=389da82f-eba7-5949-9666-fbcf1e2fa041) | No |
| [Vote: review, stake pool, survey answer unticked](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=1e475fb0-b5df-50ce-8efa-c68f93556b1e) | No |
| [Action review, stake pool: no survey for pools yet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=dc36acd5-21da-5399-81d9-3c529589d6fa) | No |
| [Action review, stake pool: no survey for pools yet, no signals yet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=1d1ca84d-7097-55c0-8399-f9740b459b24) | No |
| [Vote: review, stake pool, no survey for pools yet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=f054ac0c-f7d9-5435-b29a-d5b1f6a4cee0) | No |
| [Vote: I pay the fee, with a donation, stake pool](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=9126c13e-8ff2-5b89-a923-3e0b7d62cd82) | No |
| [Vote: I pay the fee, with a donation, committee member](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=f8909fb5-7c93-5e0f-a959-78aaf0dd808b) | No |
| [Vote: review, stake pool, no wallet connected](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=6185ebab-7741-5d70-8f67-923439b3d40a) | No |
| [Vote: review, committee member, no wallet connected](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=3b85a8e3-fdb4-8012-8009-1399dcb81b26&page-id=f1681d53-1b24-5692-8439-23b02d16d963&board-id=4943e6be-6602-5895-ae5c-ea14c3bb631a) | No |
