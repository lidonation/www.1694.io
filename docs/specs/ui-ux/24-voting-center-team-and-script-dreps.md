# 24 — Voting Center: team and script DReps

Design for [UI/UX 29 (#573)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/573): DReps run by a team or by a script, where several people draft and review and one key or several signers cast the vote. Who drafts, who approves, how the vote transaction is built and how its signatures are collected from several wallets, what happens to a half-signed transaction that expires, and how a team reads notes for the DRep only. Written 6 December 2026 against `release/2.0.0` at `f0b2a5c2`.

It builds on [spec 19](19-voting-center.md) (section 5, note keys; section 6, the vote and the survey answer in one transaction; section 7, the platform wallet), [spec 20](20-voting-center-drep.md) (the queue, the action review, the rationale page, the vote and batch dialogs, the transaction states), [spec 23](23-voting-center-moderation-notices-checklist-export.md) (notifications, the checklist on the rationale page) and [CIP-179](https://cips.cardano.org/cip/CIP-0179) schema version 5, sections "Credential proof" and "Plutus script credentials". It reads the code as it is: [`governance.ts`](../../../frontend/src/lib/cardano/governance.ts) builds a DRep vote from a key hash only, and [`transaction.ts`](../../../frontend/src/lib/cardano/transaction.ts) `assembleSignedTransaction` keeps the vkey witnesses of one wallet; [`useTransactionHandler.tsx`](../../../frontend/src/hooks/useTransactionHandler.tsx) signs with `signTx(tx, true)` and expires a reviewed transaction after `DEFAULT_TXN_TTL`, one hour.

**Penpot:** file `1694.io — 37 Voting Center: team and script DReps`, page `37 Voting Center: team and script DReps`, 402 boards in 44 families, revision 86. It is a new file linked to the shared library; the main file, the library and the files `33 Voting Center` to `36 Voting Center: moderation, notices, checklist and export` were not changed. The action review and the rationale page are spec 20's boards drawn again by the same generator, changed only where a team changes them. Board names end in `— width — theme`; language boards add ` · de`, ` · ja`, ` · sw`, ` · vi` or ` · zh` before the width.

Every DRep, member, key, script, action, transaction and figure on the boards is invented. Each board says so in a note under the page.

## 1. Scope

In: a team page for a DRep run by several people (members, roles, the approval rule, the team note key, the team's history); joining by invitation and leaving; the team's status on the queue; a draft that a drafter writes and an approver approves or sends back; building the vote transaction; collecting signatures from several wallets, with who has signed and who is missing; a half-signed transaction that expires, is discarded or is refused; native script DReps, with a 2 of 3 script as the worked example; Plutus script DReps, with what 1694.io needs to build their votes and what it cannot do; a team note key for notes for the DRep only.

Out: registering or changing a script DRep (a new set of signers is a new script, so a new DRep; this design reads the script from the chain); SPO and Constitutional Committee voters ([spec 19](19-voting-center.md), section 13, rows 27 and 28, Future); delegators' screens, which do not change: a delegator signals to a script DRep exactly as to a key DRep ([spec 21](21-voting-center-delegator.md)); email or push delivery of the team's notices (in-app only, as spec 23); translation review by native speakers.

## 2. What exists and is reused

| Need | Reused | Changed here |
|---|---|---|
| Shell, parts | Spec 03 and the shared library | Nothing. No new library part |
| The queue | Spec 20, section 5 | A **Team** tab beside **Live actions**; the status column becomes **Team status** |
| The action review | Spec 20, section 6 | The **Your vote** card becomes **Team vote**, with the draft, its approvals and the next step (section 4) |
| The rationale page and the checklist | Spec 20, section 9; spec 23, section 5 | A team draft is kept on 1694.io with its versions, not on the device (spec 20, decision 11, is for a DRep alone) |
| The vote dialog and transaction states | Spec 20, sections 10 and 11; spec 19, section 6 | Building is separate from signing; a page collects the signatures (sections 5 and 6) |
| Platform wallet | Spec 19, section 7; [UI Build 15.2 (#575)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/575) | The 10 sponsored transactions are counted per DRep, not per member's wallet |
| Note keys | Spec 19, section 5; [UI Build 15.5 (#578)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/578) | A team note key, announced by the script's signers (section 8) |
| Notifications | Spec 23, section 4 | Six notices for the team (section 10) |
| Signing | `signTx(tx, true)` in `useTransactionHandler.tsx`; `assembleSignedTransaction` | Witnesses from several wallets are kept and merged; the native script goes in the witness set (section 6.3) |

## 3. Who is who

### 3.1 Three kinds of team DRep

| Kind | Its vote is signed by | Survey answer proven by | Drawn as |
|---|---|---|---|
| **Native script** | Enough of the script's keys to satisfy it, for example any 2 of 3 | Required signers that satisfy the script (CIP-179 mechanism A), on any survey; or the vote binding on a survey the action links (mechanism B) | `Umoja Collective`, 2 of 3 |
| **Plutus script** | Whatever the script checks, through a redeemer 1694.io adds | Only the vote binding, on a survey the action links. On any other survey the answer cannot be recorded | `Ledger Commons DAO`, checks 3 of 5 keys |
| **Key DRep with a team** | Its one DRep key, held by one person | Required signer, as a DRep alone (spec 19, section 6) | Not drawn separately: the same screens with "Votes need the DRep key" and one signer |

The kind is read from the chain: the DRep credential's tag (`drep_script1…`, CIP-129 header `0x23`) and the script that registered it. 1694.io resolves the script from db-sync; it never asks a team to paste it.

### 3.2 Roles

[`Team: a native script DRep`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=8d4e3116-3af1-544c-abf7-901ebe912380) ([`375`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=470529fc-1e6c-52c0-80d8-45a6e36139eb) · [`768`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=0e5a2cfc-342c-5ddc-9acc-ca54204ec068) · [`1536`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=3b69f071-e3a6-53c1-af6b-df90fc9d72aa)) is the **Team** tab of the Voting Center. It lists the members with their roles, signer key and status.

| Role | Can | Cannot |
|---|---|---|
| **Drafter** | Write a choice and a rationale for an action, save it for the team, send it for approval | Approve their own draft |
| **Approver** | Approve a draft or ask for changes, with a comment | Sign. Approving signs nothing |
| **Signer** | Everything a drafter and an approver can; build the transaction; sign it; invite and remove drafters and approvers; change the approval rule; set up and replace the team note key | Be removed in the app: signers are the script's keys |

One person can hold several roles. Every member reads the live actions, the delegators' signals and every note for the DRep only.

### 3.3 Joining and leaving

- **Signers** join by signing in with a wallet that holds one of the script's keys. 1694.io matches the key hash against the wallet's DRep key, stake key and payment keys. The first signer to arrive sets the team up: [`Team: not set up yet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=ac96e337-d883-5d1e-8cd1-12b00b5f0494) asks them to sign one message with that key (**Sign and set up the team**; free, nothing on chain).
- **Drafters and approvers** are invited by a signer by stake address or ada handle ([`Team: invite a member`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=1a7d3e9a-2025-5da9-8215-7eb0f96891aa), [`Team: invite, no such handle`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=a13f1a41-a8f0-5c7a-861f-080ae35a639a)). The invitation lasts 14 days and is accepted by signing in with that address ([`Invitation`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=bd9c9e21-9810-5392-9211-fe0967523413), [`Invitation: no longer valid`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=419d5bfa-8008-5602-9af4-6ef25c40cfdc)). The team sees the member's chosen name and stake address.
- **Leaving.** A signer removes a drafter or an approver ([`Team: remove a member`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=65cce40b-53b9-5f77-bd9f-f3665604420d)). Removing someone replaces the team note key (section 8).
- **Not in a team.** A wallet that is not a member and holds no signer key sees [`Team: this wallet is not in a team`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=698c2afe-e009-5f64-a2f8-2c33bbb5e40c).
- **History.** [`Team: history`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=96492917-32c7-528b-9f92-45835c5ee27e) lists everything the team did, newest first, to members only.

### 3.4 The approval rule

One setting per team: how many approvals a draft needs before a signer can build its transaction, from approvers other than the drafter. The default is 1. A signer changes it; the change is in the history.

## 4. A draft's way to a vote

| Team status (queue and action review) | Meaning | Next |
|---|---|---|
| Not started | Nobody saved a draft | A drafter writes one |
| Drafting | A member saved a draft for the team | Its drafter sends it for approval |
| Waiting for approval | Sent; fewer approvals than the rule asks | An approver approves or asks for changes |
| Changes asked | An approver sent it back with a comment | The drafter edits and sends it again; every approver is asked again |
| Approved | Enough approvals | A signer builds the transaction |
| Signing | The transaction waits for signatures; the queue shows "1 of 2 signatures · expires in …" | Signers sign; the last one submits |
| Voted Yes, No or Abstain | The vote is confirmed on chain | Changed, as spec 20, if the delegators' lead moves away |

[`Voting Center: team queue`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=469e978c-b782-5a91-8bc9-5bfaaff62022) shows these in the **Team status** column. On the action review the card **Team vote** follows them:

- [`Action review: drafting`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=f0acf96a-4f21-59e9-9e7a-93c6f1a1418b): the drafter's choice, the rationale link, **Send for approval**.
- [`Action review: waiting for approval`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=7f9e1103-99d8-5271-ab7c-5e4a788e6f00): who drafted and when, the choice, the start of the rationale, the approvals asked for, **Approve** and **Ask for changes**. "Approving signs nothing. Signing comes after, by 2 of the 3 signers."
- [`Ask for changes`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=a25a8c90-ad6f-591a-a27b-a3483b77d8d3) → [`Action review: changes asked`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=3b89240f-39e0-563f-a40c-31fb2404f467): the comment (up to 500 characters) goes to the drafter; approvals already given are cleared.
- [`Action review: your own draft`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=37f9328e-d4b3-5568-ae03-94726e05afa1): a drafter who is also an approver cannot approve their own draft; the others are told.
- [`Action review: approval could not be saved`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=aee5a13b-b5d5-5622-b0ef-93304d43a82b): nothing changed; Try again.
- [`Action review: approved, ready to sign`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=db8f5bf9-e1c2-5049-b89a-df196e10208d): who approved, **Build the transaction**, **Edit the draft**.
- [`Edit an approved draft`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=63714d99-e864-54c3-8a42-08634de80faa): editing clears the approvals and discards a transaction being signed with its signatures (section 6.2).

### 4.1 The team draft

[`Rationale: team draft`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=ed74a863-d5e6-5cb4-8785-c81c21988f5a) is spec 20's rationale page for a team. The draft is **kept on 1694.io** so the team can see it, with every saved version (**This draft**, beside the text from 1024 px, under the buttons below that). It is not public until a signer publishes the rationale when building the transaction. The constitutionality checklist of spec 23 is saved with the team draft, not on the device. Two people editing at once do not overwrite each other: a save on an older version is refused with [`Rationale: a newer version was saved`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=d543ec77-eec5-58b0-a6bf-e5e08a5147b0) (open theirs, or save mine as the newest; both stay in the versions). A failed save keeps the text in the browser: [`Rationale: team draft could not be saved`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=e4d07cf2-2ae0-5b6b-a0f5-89f1c7256202).

## 5. Building the transaction

[`Build the transaction`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=f588ee5a-4d27-52b4-a181-3c3233dd7098) ([`375`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=8e2ea524-7504-51f2-b18b-b3dea6af9231)) opens from an approved draft, for a signer. It publishes the rationale to IPFS and builds the transaction; it signs nothing. Everyone who signs sees exactly what was built.

### 5.1 What the transaction holds

The vote with its rationale anchor (`voting_procedures`, voter tag 3, the DRep script hash); the survey answer under label 17 when the team answers the survey (role DRep, credential `[1, script_hash]`, the same rationale as its anchor); the native script in the witness set; the platform wallet's input and change; a validity end (`ttl`); and, when the survey answer needs it, the named signers in `required_signers`.

### 5.2 Who can sign: the survey answer decides

| DRep kind | Survey | Proof of the answer | Who may sign the transaction |
|---|---|---|---|
| Native script | Linked by the action (`body.cip179`) | The vote binding (mechanism B) | Any set that satisfies the script, for example any 2 of 3 |
| Native script | Published by 1694.io, or pinned | `required_signers` that satisfy the script (mechanism A) | **Only the signers named in the transaction.** The ledger requires a signature from every key in `required_signers`, so the builder picks them now |
| Native script | No answer (untick) | none | Any set that satisfies the script |
| Plutus script | Linked by the action | The vote binding; the ledger runs the script on the vote | Whoever the script accepts |
| Plutus script | Published by 1694.io, or pinned | **None exists.** CIP-179 has no standalone path for a Plutus credential | The vote goes without an answer: [`Build the transaction: a Plutus script DRep`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=6b5ac8b3-9d65-5829-b602-552df6642479) says so before anything is built |

The dialog shows **Who signs** as a tick list of the script's keys when the answer is proven by required signers, with the builder and the other signers who have joined ticked, up to the number the script needs, and the line "To let any 2 of the 3 sign, untick the survey answer."

### 5.3 Expiry

The transaction's validity ends 48 hours after it is built, or earlier if the action closes first or the script's own time limit comes first. The dialog and the signatures page show the date and time. A half-signed transaction that reaches it is dead: nothing was sent and nothing was charged (section 6.2). 1694.io keeps the platform wallet's input reserved for it until then.

### 5.4 Fees

The platform wallet pays, as spec 19, section 7, with the 10 sponsored transactions counted per DRep. "A signer pays the fee" uses an input from the wallet of the signer who submits; that signer must then sign even if the script is already satisfied.

### 5.5 Several votes

Spec 20's batch works for a team with approved drafts only: [`Signatures: several votes`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=60d77620-68de-5f91-b1af-77379f8d15f7) collects one set of signatures for up to the transaction's size; a second transaction is a second set. If any vote in it carries an answer proven by required signers, the named signers apply to the whole transaction.

[`Build the transaction: could not build`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=fa53559b-463c-5d27-954e-9d3cbc19b47a): the rationale is on IPFS; nothing was signed or sent; Try again.

## 6. Collecting signatures

### 6.1 The page

[`Signatures: waiting for the others`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=f09ac679-0537-5a0e-8aec-2e85c36cddaa) ([`375`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=d62813db-4b9e-59a0-a9f0-33aa563510b8) · [`768`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=b1b138c1-9b99-51f8-baee-205cc238487d) · [`1536`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=a2261f8d-1ba2-5d2e-abf6-e0216a8336db)) is a page of its own, `/[locale]/voting-center/signatures/[txId]`, linked from the queue, the action review and the notices. **What is being signed** lists the vote, the rationale address and hash, the survey answer and its proof, the fee and the transaction id. **Signatures** shows "1 of 2 signed", a bar, the expiry, each named signer with Signed and the time or Not signed yet, and the keys not named. Below 1024 px the Signatures card comes first.

### 6.2 States

| Board | When | What it says and offers |
|---|---|---|
| [`Signatures: none yet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=15011801-1eb4-5b9d-b737-70eb03f62e8b) | Built; this wallet holds a missing key | 0 of 2 signed; **Sign with this wallet**; signing sends nothing while more signatures are needed |
| [`Signatures: waiting for your wallet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=731e0d7e-c33c-535a-bb7a-2eb9b38721c3) | The wallet is open | Pending; declining changes nothing |
| [`Signatures: waiting for the others`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=f09ac679-0537-5a0e-8aec-2e85c36cddaa) | You signed | Waiting for the named signer; **Copy the link for the signers**; they were told |
| [`Signatures: the last signature`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=d3d190cd-00ea-52ce-a223-609966ad8207) | Yours completes the script | **Sign and submit**: the last signature sends the vote |
| [`Signatures: confirmed`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=ff947be3-b13f-5850-8187-8fa84710d417) | On chain | The vote, the rationale and the answer in one transaction |
| [`Signatures: loading`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=94df5ea6-8732-5214-a49d-684e216f3c11) | Loading | Skeleton |
| [`Signatures: expired`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=3599ea3c-5293-540f-b9a4-5fd4f25ebfd6) | The validity end passed | "No valid signatures"; nothing sent or charged; the transaction is marked No longer valid; **Build it again** from the approved draft |
| [`Signatures: discarded, the draft changed`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=6c89ee38-0e60-553a-b6d0-9b08834dd775) | Someone edited the draft after building | "No valid signatures"; the draft is back with the approvers; a signer builds a new transaction after approval |
| [`Signatures: not a named signer`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=ef38789e-7101-585a-9c01-4081c328e2fc) | This wallet's key is not in `required_signers` | It was built for two others; **Build it again with me** drops the signatures collected |
| [`Signatures: not accepted by the network`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=04d89633-aef4-5d31-9203-c03189cb9709) | Submission refused, for example a spent fee input | Nothing changed on chain; build it again |

A wallet that holds no key of the script sees the same page without a button and "This wallet holds none of the keys still needed." A wallet whose signature does not verify for a needed key is refused before anything is stored.

### 6.3 How the witnesses are kept

The transaction body is fixed when it is built and stored on 1694.io with its id. Each signer's browser calls `signTx(tx, true)`; the wallet returns a witness set; 1694.io keeps the vkey witness for each needed key after checking its signature against the body hash. When the script is satisfied, the last signer's browser assembles the body, every stored vkey witness, the native script and the platform wallet's witness, and submits. `assembleSignedTransaction` today keeps one wallet's vkeys only; the build ticket extends it to merge several and to add the script. Witnesses are not secret; the body cannot change without discarding them all.

### 6.4 Wallets and keys

A signer key can be a wallet's DRep key, stake key or a payment key. The page tells the signer which key of theirs is needed. Whether every CIP-30 wallet signs for a native script key it does not see in `required_signers` is not known; see decision 4 and section 13.6.

## 7. Plutus script DReps

[`Team: a Plutus script DRep`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=82f05501-7ac2-5fb0-b85c-b23c7e899953) asks the team what 1694.io must add to run their script on a vote: the **reference input** that holds the script (checked on chain), the **redeemer** for a vote as Plutus data in JSON, and the **keys the script checks** (added as required signers for those who sign). Collateral comes from the wallet of the signer who submits. **Save and test** builds a vote and runs the script on it without signing ([`Team: a Plutus script DRep, tested`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=6f061d0a-bf71-56df-90db-0fe75accc566)); every real vote is run the same way before anyone is asked to sign, and 1694.io never submits a vote the script rejected.

When the test fails because the script needs something 1694.io does not add (a datum, an input or output at its own address, a time window it cannot meet), [`Team: a Plutus script 1694.io cannot build for`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=7fd484b3-83e6-5389-9371-6ccafc7890bf) says so. The team can still read signals, draft and approve here, and builds the vote with its own tools from the approved rationale's address and hash. [`Team: a script that can no longer vote`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=8f2099b3-2f06-5ea0-bcb4-6dce6d3a97b9) is the refusal for a native script whose time lock has passed.

## 8. Team note key

Notes for the DRep only are sealed to the DRep's note key (spec 19, section 5). A script has no key to sign the message the key is derived from, so a team has a **team note key** instead ([`Team note key: set up`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=0042ddad-bdb8-5959-a4b5-53bc1c847464)):

1. A signer's browser makes a random X25519 key pair for the DRep.
2. Its public half is announced on chain in a transaction that satisfies the script: [`Signatures: team note key`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=36584001-e2af-59e4-87ea-04ed862d3d51) collects it like a vote, with its signers as required signers. A Plutus script cannot prove a metadata record on its own, so its announcement rides in the team's next vote transaction, where the script is run.
3. The private half is sealed to each member's own note key (derived from their stake key, as a delegator's, spec 21) and kept on 1694.io. 1694.io cannot open it.
4. A member who joins later gets it from the next member who has it and opens the Voting Center. Until then their notes wait: [`Action review: notes waiting for the team key`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=deb14af7-8068-5f4f-a11b-3ed43770bb30).
5. Removing a member replaces the key: version 2 is made and announced; delegators seal new notes to it once it is on chain. Notes sealed to version 1 stay readable to anyone who kept it, and the dialog says so.

A key DRep with a team switches to a team note key the same way, announced with its DRep key.

## 9. Worked examples

### 9.1 A 2 of 3 native script

```
script  (hash 5d0f…9e21, drep_script1k8w…3vqe)
  atLeast 2 of
    sig 7c1e…a90b   Amara Okafor
    sig 3fa2…19c4   Kwame Mensah
    sig d04b…e771   Lina Haddad
```

The action "Withdraw ₳ 1,240,000 for open-source stake pool tooling, 2026" links no survey, so 1694.io published one. Tomás drafts Yes; Wanjiru approves; Amara builds.

| Part of the transaction | Value |
|---|---|
| `voting_procedures` | `{ [3, 5d0f…9e21]: { gov_action1q7x4…m4d2#0: [1 (Yes), [ipfs://bafybeih…k3qa, 9e41c7…5d20f3]] } }` |
| Label 17 | `[1, [ { 0: 5, 1: [5f1c…a09e, 0], 2: 0 (DRep), 3: [1, 5d0f…9e21], 4: [ [0, 0 (Yes)] ], 5: [ipfs://bafybeih…k3qa, 9e41c7…5d20f3] } ]]` |
| `required_signers` | `[7c1e…a90b, 3fa2…19c4]`: Amara and Kwame, named at building |
| Witness set | the native script; vkey witnesses of 7c1e…a90b and 3fa2…19c4; the platform wallet's |
| `ttl` | the slot of 7 Dec 2026, 10:40, 48 hours after building |

Amara signs (1 of 2); Kwame's signature completes the script and submits. If Kwame cannot sign, Lina cannot replace him in this transaction: a signer builds it again with Lina named and everyone signs anew. Had the action linked its survey, `required_signers` would be empty and any two of the three could sign, the vote binding proving the answer. Unticking the survey answer gives the same freedom without an answer.

### 9.2 A Plutus script

`Ledger Commons DAO` is a Plutus V3 script (hash a91f…3c0d) in reference input 4be1c9…07a2#0 that accepts a vote when 3 of 5 listed keys sign. Its redeemer for a vote is `{ "constructor": 0, "fields": [] }`.

- On the 1694.io survey above, the transaction holds the vote, the reference input, the redeemer, collateral from the submitter and the three signers in `required_signers`. **No label 17 answer**: CIP-179 has no proof for a Plutus credential outside a vote binding, and the binding needs a survey the action links. The build dialog and the signatures page say so; the DRep's record shows the vote without an answer.
- On an action that links its survey, the same transaction also carries the answer with credential `[1, a91f…3c0d]` and role DRep; the ledger's run of the script on the vote is the proof.

## 10. Notifications for a team

Added to spec 23's list, in-app only, one per recipient with a dedupe key per event:

| # | Notice | To | Link |
|---|---|---|---|
| T1 | A draft waits for your approval | Approvers other than the drafter | The action review |
| T2 | Changes asked on your draft | Its drafter | The action review |
| T3 | Your signature is needed, with the expiry | Named signers, or every signer when none is named | The signatures page |
| T4 | The team's vote is confirmed | Every member | The action review |
| T5 | A transaction expired, or was discarded | Signers who signed, and its builder | The signatures page |
| T6 | You were invited to a team | The invited stake address, if it has signed in before | The invitation |

## 11. Decisions

Taken as defaults for this design and **approved by Darlington on 7 December 2026** ("your choices works for me"). They are the decisions for the build:

| # | Question | Decision |
|---|---|---|
| 1 | Roles | Drafter, approver, signer; one person may hold several; signers are the script's keys and manage the team |
| 2 | Approval rule | 1 approval from someone other than the drafter, changeable by a signer |
| 3 | Where team drafts live | On 1694.io, with versions, readable by the team and not encrypted; not on the device as for a DRep alone |
| 4 | Signers named in the transaction | Only when a survey answer is proven by required signers (our or a pinned survey); otherwise any set that satisfies the script. The alternative, always naming them, is safer for wallets that sign only for listed keys, but loses "any 2 of 3" |
| 5 | Which signers are pre-ticked | The builder, then the other signers who have joined, up to the number the script needs; the builder can change them |
| 6 | Expiry of a transaction being signed | 48 hours, or earlier if the action closes or the script's time limit comes first |
| 7 | Who submits | The signer whose signature completes the script, in the same step ("Sign and submit") |
| 8 | Editing an approved draft | Clears approvals and discards a transaction being signed, with a confirmation |
| 9 | Sponsored transactions | 10 per DRep, not per member's wallet |
| 10 | Plutus scripts | Reference input, a fixed redeemer and the keys checked, set by the team; a test run before saving and before every signature; collateral from the submitter; otherwise refuse and leave the build to the team's own tools |
| 11 | Plutus survey answers | Only on a survey the action links; said before building and on the record |
| 12 | Team note key | Random key, announced by the script's signers, sealed to each member's note key; replaced when a member leaves; a key DRep with a team switches to it |
| 13 | Invitations | By stake address or ada handle, 14 days, roles drafter and approver only |
| 14 | History | Kept for the life of the team, members only |

## 12. Requirements the boards cannot show

- The signatures page refreshes the count without a reload (polling or a server event) and announces a new signature politely; the expiry is in the reader's time zone and locale, with the absolute time in text.
- "Sign with this wallet" is shown only when the connected wallet holds a key still needed; the check runs again after the wallet returns, before a witness is stored.
- Each signature is verified against the body hash and the key before it is stored; a transaction whose body or inputs changed is never offered for signing.
- A draft save sends the version it was based on; a save on an older version is refused with `409` and the newer version's author and time.
- The team page, the invitation and the signatures page are reachable only by members, the invited address, and signers or members respectively; anyone else gets the not-found page.
- The member table is a table from 768 px and a list of cards below, with the same reading order. Roles are text, not only colour; badges carry their words.
- Dialogs trap focus, start at the title and return focus to the control that opened them; Escape closes them except while publishing, building or signing.
- Texts grow up to about 40% in German and Swahili; nothing here has a width that depends on English.
- With reduced motion, nothing animates.

These are requirements for the build ticket. None of them is tested by this design.

## 13. Coverage and evidence

### 13.1 Screen by state

Each cell names the family; every family is drawn at 375, 768, 1280 and 1536 px in light and dark.

| Screen | Default | Loading | Empty | Error | Refusal |
|---|---|---|---|---|---|
| Team page | [`Team: a native script DRep`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=8d4e3116-3af1-544c-abf7-901ebe912380) | [`Team: loading`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=df0d205e-b22a-5b6d-9ff0-96d33681e636) | [`Team: not set up yet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=ac96e337-d883-5d1e-8cd1-12b00b5f0494) | [`Team: could not load`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=6a1735c0-1e14-572f-a2fa-8ae833103f17) | [`Team: this wallet is not in a team`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=698c2afe-e009-5f64-a2f8-2c33bbb5e40c) |
| Invite a member | [`Team: invite a member`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=1a7d3e9a-2025-5da9-8215-7eb0f96891aa) | not applicable: the dialog opens on the team page already loaded; nothing loads | not applicable: the dialog starts with empty fields, drawn filled to show the resolved handle | [`Team: invite, no such handle`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=a13f1a41-a8f0-5c7a-861f-080ae35a639a) | not applicable: only signers see Invite a member; anyone else has no control to open it |
| A Plutus script DRep | [`Team: a Plutus script DRep`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=82f05501-7ac2-5fb0-b85c-b23c7e899953) | not applicable: the settings load with the team page | not applicable: drawn empty-ready: the fields are what the team fills in | [`Team: a Plutus script 1694.io cannot build for`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=7fd484b3-83e6-5389-9371-6ccafc7890bf) | [`Team: a script that can no longer vote`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=8f2099b3-2f06-5ea0-bcb4-6dce6d3a97b9) |
| Invitation | [`Invitation`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=bd9c9e21-9810-5392-9211-fe0967523413) | not applicable: the invitation loads with the page as the team page does | not applicable: an invitation always names one team | not applicable: shown as Team: could not load | [`Invitation: no longer valid`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=419d5bfa-8008-5602-9af4-6ef25c40cfdc) |
| Team queue | [`Voting Center: team queue`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=469e978c-b782-5a91-8bc9-5bfaaff62022) | not applicable: spec 20's Voting Center: loading, unchanged | not applicable: spec 20's Voting Center: no live actions, unchanged | not applicable: spec 20's Voting Center: could not load, unchanged | [`Team: this wallet is not in a team`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=698c2afe-e009-5f64-a2f8-2c33bbb5e40c) |
| Team vote on the action review | [`Action review: waiting for approval`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=7f9e1103-99d8-5271-ab7c-5e4a788e6f00) | not applicable: spec 20's Action review: loading, unchanged | [`Action review: drafting`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=f0acf96a-4f21-59e9-9e7a-93c6f1a1418b) | [`Action review: approval could not be saved`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=aee5a13b-b5d5-5622-b0ef-93304d43a82b) | [`Action review: your own draft`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=37f9328e-d4b3-5568-ae03-94726e05afa1) |
| Team draft of the rationale | [`Rationale: team draft`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=ed74a863-d5e6-5cb4-8785-c81c21988f5a) | not applicable: spec 20's Rationale: loading, unchanged | not applicable: spec 20's Rationale: empty, unchanged | [`Rationale: team draft could not be saved`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=e4d07cf2-2ae0-5b6b-a0f5-89f1c7256202) | [`Rationale: a newer version was saved`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=d543ec77-eec5-58b0-a6bf-e5e08a5147b0) |
| Build the transaction | [`Build the transaction`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=f588ee5a-4d27-52b4-a181-3c3233dd7098) | not applicable: the dialog shows the pending button of spec 20 while it publishes and builds | not applicable: only an approved draft can be built | [`Build the transaction: could not build`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=fa53559b-463c-5d27-954e-9d3cbc19b47a) | [`Build the transaction: a Plutus script DRep`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=6b5ac8b3-9d65-5829-b602-552df6642479) |
| Signatures | [`Signatures: waiting for the others`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=f09ac679-0537-5a0e-8aec-2e85c36cddaa) | [`Signatures: loading`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=94df5ea6-8732-5214-a49d-684e216f3c11) | [`Signatures: none yet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=15011801-1eb4-5b9d-b737-70eb03f62e8b) | [`Signatures: not accepted by the network`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=04d89633-aef4-5d31-9203-c03189cb9709) | [`Signatures: not a named signer`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=ef38789e-7101-585a-9c01-4081c328e2fc) |
| Team note key | [`Team note key: set up`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=0042ddad-bdb8-5959-a4b5-53bc1c847464) | not applicable: the dialog opens on the team page already loaded | not applicable: the key is made when the dialog is confirmed | not applicable: its announcement is collected and fails like any transaction on the signatures page | [`Action review: notes waiting for the team key`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=deb14af7-8068-5f4f-a11b-3ed43770bb30) |

### 13.2 Languages

The default of five screens (`Team: a native script DRep`, `Voting Center: team queue`, `Action review: waiting for approval`, `Build the transaction`, `Signatures: waiting for the others`) at 1280 and 375 px light in German, Japanese, Swahili, Vietnamese and Chinese: 50 boards. The new words were machine translated with the repository glossaries and are not reviewed by native speakers.

### 13.3 Every family

**The team** (16): [`Team: a native script DRep`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=8d4e3116-3af1-544c-abf7-901ebe912380), [`Team: loading`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=df0d205e-b22a-5b6d-9ff0-96d33681e636), [`Team: could not load`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=6a1735c0-1e14-572f-a2fa-8ae833103f17), [`Team: not set up yet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=ac96e337-d883-5d1e-8cd1-12b00b5f0494), [`Team: this wallet is not in a team`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=698c2afe-e009-5f64-a2f8-2c33bbb5e40c), [`Team: invite a member`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=1a7d3e9a-2025-5da9-8215-7eb0f96891aa), [`Team: invite, no such handle`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=a13f1a41-a8f0-5c7a-861f-080ae35a639a), [`Team: remove a member`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=65cce40b-53b9-5f77-bd9f-f3665604420d), [`Team: a Plutus script DRep`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=82f05501-7ac2-5fb0-b85c-b23c7e899953), [`Team: a Plutus script DRep, tested`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=6f061d0a-bf71-56df-90db-0fe75accc566), [`Team: a Plutus script 1694.io cannot build for`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=7fd484b3-83e6-5389-9371-6ccafc7890bf), [`Team: a script that can no longer vote`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=8f2099b3-2f06-5ea0-bcb4-6dce6d3a97b9), [`Team: history`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=96492917-32c7-528b-9f92-45835c5ee27e), [`Invitation`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=bd9c9e21-9810-5392-9211-fe0967523413), [`Invitation: no longer valid`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=419d5bfa-8008-5602-9af4-6ef25c40cfdc), [`Team note key: set up`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=0042ddad-bdb8-5959-a4b5-53bc1c847464).

**Drafts and approval** (13): [`Action review: notes waiting for the team key`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=deb14af7-8068-5f4f-a11b-3ed43770bb30), [`Voting Center: team queue`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=469e978c-b782-5a91-8bc9-5bfaaff62022), [`Action review: drafting`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=f0acf96a-4f21-59e9-9e7a-93c6f1a1418b), [`Action review: waiting for approval`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=7f9e1103-99d8-5271-ab7c-5e4a788e6f00), [`Action review: your own draft`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=37f9328e-d4b3-5568-ae03-94726e05afa1), [`Action review: approval could not be saved`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=aee5a13b-b5d5-5622-b0ef-93304d43a82b), [`Ask for changes`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=a25a8c90-ad6f-591a-a27b-a3483b77d8d3), [`Action review: changes asked`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=3b89240f-39e0-563f-a40c-31fb2404f467), [`Action review: approved, ready to sign`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=db8f5bf9-e1c2-5049-b89a-df196e10208d), [`Edit an approved draft`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=63714d99-e864-54c3-8a42-08634de80faa), [`Rationale: team draft`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=ed74a863-d5e6-5cb4-8785-c81c21988f5a), [`Rationale: team draft could not be saved`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=e4d07cf2-2ae0-5b6b-a0f5-89f1c7256202), [`Rationale: a newer version was saved`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=d543ec77-eec5-58b0-a6bf-e5e08a5147b0).

**Building and signing** (15): [`Build the transaction`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=f588ee5a-4d27-52b4-a181-3c3233dd7098), [`Build the transaction: a Plutus script DRep`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=6b5ac8b3-9d65-5829-b602-552df6642479), [`Build the transaction: could not build`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=fa53559b-463c-5d27-954e-9d3cbc19b47a), [`Signatures: none yet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=15011801-1eb4-5b9d-b737-70eb03f62e8b), [`Signatures: waiting for your wallet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=731e0d7e-c33c-535a-bb7a-2eb9b38721c3), [`Signatures: waiting for the others`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=f09ac679-0537-5a0e-8aec-2e85c36cddaa), [`Signatures: the last signature`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=d3d190cd-00ea-52ce-a223-609966ad8207), [`Signatures: confirmed`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=ff947be3-b13f-5850-8187-8fa84710d417), [`Signatures: loading`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=94df5ea6-8732-5214-a49d-684e216f3c11), [`Signatures: expired`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=3599ea3c-5293-540f-b9a4-5fd4f25ebfd6), [`Signatures: discarded, the draft changed`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=6c89ee38-0e60-553a-b6d0-9b08834dd775), [`Signatures: not a named signer`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=ef38789e-7101-585a-9c01-4081c328e2fc), [`Signatures: not accepted by the network`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=04d89633-aef4-5d31-9203-c03189cb9709), [`Signatures: several votes`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=60d77620-68de-5f91-b1af-77379f8d15f7), [`Signatures: team note key`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e555ddbb827&page-id=f6bf2505-3319-5e5e-bef5-cb2a7cb2f728&board-id=36584001-e2af-59e4-87ea-04ed862d3d51).

### 13.4 Checks

| Layer | What | How | Result |
|---|---|---|---|
| Structure | Eleven checks: states per screen (S1), every family at 4 widths and 2 themes (S2), languages (S3), members and roles (S4), drafts and approval (S5), building and who signs (S6), the signatures page (S7), the team note key (S8), script refusals (S9), links (S10), header and design note (S11) | [`checks/voting_center_team_boards.py`](checks/voting_center_team_boards.py) on the read-back of revision 86 (17 unit tests) | **pass**: S1 pass, S2 pass, S3 pass, S4 pass, S5 pass, S6 pass, S7 pass, S8 pass, S9 pass, S10 pass, S11 pass; 402 boards, 986 links |
| Write | Every planned object on the page, in order | Read-back after the add-only writer | **pass**: 402 boards, 63,503 objects, 0 missing, 0 extra, order equal, 986 links; 8 flows sent |
| Geometry and contrast | Layers inside their board, the text pairs of a dialog not overlapping, every text against the layers under it, 4.5:1 or 3:1 from 24 px | `geometry_audit.py` of the lido-design checks on the build | **pass**: 129,530 checks, 0 failed. Not a WCAG conformance claim |
| Text fit, estimated | Every text wrapped with the fonts’ metrics against its box | `audit.py` | **pass** for this design’s texts: 32,268 texts. 70 site headers at 768 px carry the cloned title whose box is 1 px short of the estimate (59 for 60 px), as in specs 21 to 23 |
| Text fit, rendered | Every text block measured in Penpot’s own renderer | Headless render of all 402 boards through `render.html` | **pass**: 402 of 402 boards rendered, 32,268 texts measured, 0 overflowing, 0 page errors |
| Visual | Hierarchy, spacing, truncation, copy, themes | Every family at 375 px in both themes, 768 px light and 1280 px dark read in Penpot’s renders by a vision model, then by hand | findings in 13.5 |
| Prototype behaviour | Journeys clicked through | | **not run** |
| Accessibility in use | Keyboard, focus, screen reader | | **not run** (requirements in section 12) |

Evidence: [`evidence/573-voting-center-teams.json`](evidence/573-voting-center-teams.json); the generator, manifest and plan ([Files](https://qm.2lovelaces.io/files?file=a955d327a2ff44d0b6e780f916e73fbb)); the native renders ([Files](https://qm.2lovelaces.io/files?file=c58a73d95e394fa08099c994ec9e5cb8)).

### 13.5 What the renders found, and the fix

Two passes: rough local previews of every family at 375 and 1536 px, then Penpot's own renders of all 402 boards at revision 57, each read by a vision model asked for layout and copy defects and checked by hand. Fixed, then written again and rendered again at revision 86.

| # | Found | Severity | Fix | Rechecked |
|---|---|---|---|---|
| 1 | The signatures card said "1 of 2 signed" with a half bar on an expired or discarded transaction, while the banner said the signature no longer counts | high | "No valid signatures", an empty bar, each signature "Signed, no longer counts", and the transaction marked **No longer valid** | Native renders; check S7 |
| 2 | On the action review the team's status badge sat next to the action type and read as the action's own status ("Approved" beside a live tally under its threshold) | medium | The badge says "Team: Approved", "Team: Waiting for approval" and so on | Native renders |
| 3 | Delegator counts: the team sample used 380 delegators with spec 20's 96 signals and 23.3%, which do not divide | medium | The team keeps spec 20's 412 delegators | Previews |
| 4 | The team draft's word and character count (96 words, 541 characters, as on spec 20's boards) did not match the 72 words and 392 characters of the sample text | medium | 72 words and 392 characters everywhere on this file; spec 20's boards are not changed | Native renders |
| 5 | The versions of a team draft were drawn only from 1024 px | medium | Below 1024 px **This draft** sits under the buttons | Check S5 at every width |
| 6 | The Plutus page said "team of 7" next to 5 keys; the tested state still offered **Save and test**; the refusal called an output an input | medium | "Votes need 3 of the 5 keys its script checks"; tested and refused states offer **Test again** and **Change the settings**; the refusal names the output at the script's address | Native renders |
| 7 | "Build the transaction: could not build" said the rationale was published while the Rationale row said it would be published when building | medium | The row gives the published address and says trying again uses the same file | Native renders |
| 8 | The team's lead line "team of 5 · votes need 2 of 3 signers" read as a contradiction | low | "5 members, 3 of them signers · votes need 2 of the 3 signers" | Native renders |
| 9 | The disabled Signer choice in the invitation was a near-invisible box | low | A bordered disabled box, "Signer, set by the script", and "They cannot be invited." | Native renders |
| 10 | The team history ended with **Show older** under "set up the team"; Tomás's and Kwame's joining was missing | low | "That is everything since the team was set up."; the two entries added | Native renders |
| 11 | The member table's "No key" for drafters and approvers read as "no note key" next to the team note key | low | "Not a signer" | Native renders |
| 12 | Copy: the expiry line "later than that"; "It expired …, or a signer withdrew it"; a stray ellipsis after the rationale's first sentences; the confirmed fee still "about"; the Lina line without context; a slot number that did not fall on its date | low | Each reworded or corrected | Native renders |

Open, not fixed in this pass:

| # | Finding | Severity |
|---|---|---|
| A | The cloned site footer's wordmark wraps ("16" over "94.io") in Penpot's renders at 375 and 768 px | from the cloned site shell, which this design does not change; not checked against the earlier files |
| B | The site header's title box is 1 px short of the estimate at 768 px (59 for 60 px) on every board | from the shell, as in specs 21 to 23 |
| C | A few texts are estimated a line taller than they render, leaving a wider gap under one bullet of a list (the remove dialog) | low |
| D | The checklist item for Article II, Section 7.6 reads awkwardly ("Ada an administrator holds stays in separate accounts …") | spec 23's words, awaiting Darlington's review there; not changed here |
| E | The header and footer of the language boards are in English | by design here; the shell's languages are spec 03's |

### 13.6 Not verified

- No prototype journey was executed: the links are checked to exist and to point at boards, not clicked through.
- No transaction was built or signed. Collecting witnesses from several CIP-30 wallets, the native script in the witness set, and whether wallets sign for a script key not listed in `required_signers` are design until proven on Preview with real and hardware wallets ([UI Build 15.24, #597](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/597)). Ledger signs script keys only in its multisig mode (CIP-1854 paths).
- The Plutus settings and test run are a design; no Plutus DRep was tried.
- Keyboard order, focus, screen-reader output and reduced motion are requirements (section 12), not tested.
- Contrast is computed from flat colours of text on its background on the boards; it is not a WCAG conformance claim.
- The translations are not reviewed by native speakers.
- Nothing is built, so there is no parity to compare.

## 14. Build ticket checked against the boards

| Ticket | Matches | Design moved or added |
|---|---|---|
| [UI Build 15.25 (#598)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/598) team and script DReps | Roles, approval and collecting signatures; native scripts prove a survey answer through required signers that satisfy the script; Plutus scripts only through the vote binding of a linked survey, and the screen says so otherwise; team note keys announced by the script's signers; a 2 of 3 vote on Preview and a half-signed transaction expiring | Signers come from the script and manage the team; approval rule 1 by default, never by the drafter; team drafts on 1694.io with versions and `409`; building separate from signing, with the signers **named at building** whenever the answer is proven by required signers; expiry 48 hours or earlier; the signatures page and its states; Plutus settings with a test run and collateral from the submitter, and a refusal when 1694.io cannot build; the team note key sealed to each member and replaced when someone leaves; six notices added to #587's trigger logic; sponsored transactions per DRep. The ticket's description gets a "From the design" section with these points |

## 15. Acceptance criteria for the build

1. A script DRep's kind and script are read from the chain; a native script's keys become its signers; a wallet holding one of them can set up the team, and anyone else is refused as drawn.
2. Signers invite drafters and approvers by stake address or ada handle; invitations expire after 14 days; removing a member replaces the team note key.
3. Team drafts are kept on 1694.io with versions; a save on an older version returns `409`; the checklist marks are saved with the draft.
4. A draft needs the rule's approvals from approvers other than its drafter; asking for changes clears approvals; editing an approved draft clears approvals and discards a transaction being signed.
5. Building publishes the rationale and builds one transaction with the vote, the survey answer when chosen, the native script, the platform input and a `ttl` 48 hours ahead or earlier; when the answer is proven by required signers, exactly the chosen signers are in `required_signers`.
6. A Plutus script DRep's vote on a survey the action does not link carries no label 17 answer, and the screens say so; on a linked survey it carries the answer bound by the vote.
7. Each signature is verified and stored; the page shows who signed and who is missing; the signature that satisfies the script submits; a 2 of 3 native script vote is confirmed on Preview with two signers.
8. A half-signed transaction past its `ttl` is shown as expired, nothing was submitted, and **Build it again** starts from the approved draft; a test on Preview lets one expire.
9. The team note key is announced in a transaction that satisfies the script, sealed to each member, shared with a new member by a member's browser, and replaced as version 2 when someone leaves.
10. The six notices of section 10 are written once per recipient.
11. Every screen has its loading, empty, error and refusal state as drawn, at 375, 768, 1280 and 1536 px in both themes; the public strings are in the six catalogs.
