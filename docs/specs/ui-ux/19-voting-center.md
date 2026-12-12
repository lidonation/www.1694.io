# 19 — Voting Center on CIP-179: on-chain signals, private notes and DRep votes

> Copied into the repository on 6 December 2026 for [UI/UX 25 (#569)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/569) from the approved spec page ([Voting Center spec](https://qm.2lovelaces.io/files?file=e8af59114a7e447b9f65f2e5ebf4c59d), 4 December 2026). The words are unchanged; only the format is. The DRep screens are designed in [spec 20](20-voting-center-drep.md).

How 1694.io moves delegator signals and polls on chain with CIP-179, keeps notes private by encrypting them to the DRep's key, and lets a DRep vote and answer in one transaction. Read the open questions at the end; build tickets are written after you approve this.

**Project** voltaire/www.1694.io · **Date** 4 Dec 2026 · **Standard** [CIP-179](https://cips.cardano.org/cip/CIP-0179), Proposed, schema version 5 · **Code read at** release/2.0.0 ff478331

17 decisions locked · 0 open questions · 2 tickets filed on the day.

## 1. Decisions

| Topic | Decision |
|---|---|
| Where signals live | All on chain as CIP-179 responses. No off-chain signal path in the Voting Center. |
| Private notes | Encrypted to the DRep's key (section 5), stored on IPFS, anchored in the response. |
| Who may signal | Only wallets delegated to a registered DRep. Always Abstain and Always No Confidence do not count; delegation to a pool alone is not enough. |
| Sign-in and signing | DReps use the DRep key. Delegators use the stake key through the wallet's CIP-95 flow. For pools and committee members see [spec 25](25-ballot-registration-and-voter-roles.md#73-sign-in). Ticket [#561](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/561). |
| Fees | The platform wallet pays a wallet's first 10 transactions; after that the person pays their own fees. Anyone can choose to pay and donate 2 ada or more to the platform wallet. No other limit. |
| Anonymous notes | Dropped. |
| Notifications | In-app only for now. Event delivery moves to Adder later. |
| Pin grace period | 6 hours. |
| DRep match | Kept, in the Voting Center and as a sortable Match column on the DRep directory (section 10). |
| Platform key | One basic key pair. It owns 1694.io surveys and pays sponsored fees. |
| Which survey | Answer an existing matching survey if it admits the role; otherwise use ours. See [spec 25](25-ballot-registration-and-voter-roles.md#75-survey-answer-and-sentiment) for the two-role survey changeover. |
| Budget polls from GovTool | GovTool only, until GovTool supports CIP-179. |
| Chain data | Stay on db-sync. The Dingo and Adder experiment continues separately. Index every CIP-179 survey, not only ours. |
| Survey module | Future. Spec and design ticket [#562](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/562) sits in Open. |

**Still as agreed earlier.** Sentiment heuristics, live stake while voting and a snapshot at close, signals following the delegator, moderation, notifications, DRep reply, batch voting, the public DRep scorecard, the constitutionality helper, export, and team and script DReps last.

## 2. How it fits together

[Spec 25](25-ballot-registration-and-voter-roles.md#7-stake-pools-and-committee-members) extends local voting to eligible stake pools and constitutional committee members. Sign-in proves a pool cold key or committee hot credential. DRep and delegator flows below still apply to those roles.

**Delegator.** Signs in with the stake key. Sees each open action, picks Yes, No or Abstain, optionally writes a note and chooses public or DRep-only. 1694.io builds one transaction holding the CIP-179 response(s), the platform wallet pays unless the person chose to pay, the wallet signs with the stake key, 1694.io adds its own signature and submits.

**DRep.** Signs in with the DRep key. Works the queue, reads delegator sentiment (public answers from the chain, private notes decrypted in their browser), drafts a rationale, then votes. The vote transaction can also carry the DRep's own answer to the action's survey, and can batch many votes.

**Everyone.** Reads results built only from the chain: each survey's answers by role, 1694.io's stake weighting labelled as ours with its snapshot epoch, and each delegator's alignment with their DRep.

## 3. The delegator signal on chain

[Spec 25](25-ballot-registration-and-voter-roles.md#75-survey-answer-and-sentiment) keeps DRep delegation mandatory (D10). The screen names the DRep and the pool when present; one answer counts for both and in network sentiment. Pool-only wallets cannot signal, and pools never see DRep-only notes.

-   **Format.** A CIP-179 response under metadata label 17: schema version, the survey reference (definition transaction id and index), role 3 (Stakeholder), the person's stake credential, and one single-choice answer.
-   **Proof.** The stake key hash goes in the transaction's required signers, so the ledger checks the signature (the CIP's mechanism A). This replaces the CIP-8 signed signal agreed earlier; no message signing is needed for a signal.
-   **Abstain.** Our own surveys have an explicit Abstain option and mark the question required, so Abstain is a counted choice and never confused with not answering.
-   **Changing your mind.** A later response from the same survey, role and credential replaces the earlier one in full, until the survey's end epoch.
-   **Batching.** One transaction can carry responses to many surveys, so a delegator can answer every open action at once. A transaction holds at most one label 17 payload, so all responses go in one array.
-   **Note.** The optional response field 5 anchors the note: an IPFS URI plus the blake2b-256 hash of the stored bytes. Public notes are a plain CIP-100 style document; DRep-only notes are the encrypted envelope in section 5.
-   **Eligibility.** Our UI and tallies admit only stake credentials delegated to a DRep. Answers from other credentials still exist on chain and are shown in a separate "Other respondents" row, never in the DRep's sentiment.

**Public forever.** The choice and the stake credential are permanently on chain. The signal screen must say so before signing. A note can be private; the choice cannot.

## 4. Which survey an action uses

[Spec 25](25-ballot-registration-and-voter-roles.md#75-survey-answer-and-sentiment) supersedes the two-role publisher rule (D8, D13). For a pool or committee member, use a matching survey that admits that role, or use ours. Publish a second survey once for live actions with an earlier two-role 1694.io survey. A matching survey still gives a pool a sentiment panel even when the pool cannot answer it.

A governance action's anchor is fixed when it is proposed, so whether it links a survey is known as soon as the action is indexed. The rule, in order:

1.  **Linked survey.** The action's CIP-108 anchor carries `body.cip179` pointing at a valid survey whose end epoch equals the action's expiry epoch. Use it if it has a single-choice question that maps to Yes, No and Abstain and admits the Stakeholder role.
2.  **Pinned survey.** An admin pins an existing standalone survey to the action (for example one created on DRepTalk or Civitas Explorer). Same mapping test.
3.  **Our own survey.** Otherwise 1694.io publishes one: owner is the platform key, roles DRep, Stake pool, Committee member and Stakeholder, end epoch equal to the action's expiry epoch, public mode, one required single-choice question with Yes, No and Abstain. Presentation text and the action id sit in an external content document on IPFS. New actions found in one run are defined in one transaction.

If a linked survey admits DReps but not Stakeholders, DReps answer there and delegators answer ours. The page says which survey each answer came from.

Our publisher waits 6 hours after a new action appears so an admin can pin an existing survey first.

## 5. Private notes: encrypting to the DRep's key

**Yes, this is possible, with one indirection.** Anyone can encrypt to the DRep's public key (an Ed25519 key converts to an X25519 key). The problem is decryption: wallets never expose the private key, and CIP-30 and CIP-95 only offer signing. So the DRep's decryption key is derived from a signature the wallet can always reproduce.

### Note key, set up once per DRep

1.  The DRep signs a fixed message with their DRep key through CIP-95 `signData`. The message names 1694.io, the network, the DRep ID and the version, and says to sign it only on 1694.io.
2.  Ed25519 signatures are deterministic, so the same message always gives the same signature. The browser runs HKDF-SHA256 over the signature to get an X25519 key pair. The signature never leaves the browser.
3.  The DRep publishes the public half on chain: a small metadata record under a 1694.io label, with the DRep key hash in required signers so the ledger proves it came from the DRep. The platform wallet pays.

### Writing and reading a DRep-only note

-   The delegator's browser seals the note with a fresh ephemeral key (X25519 plus XChaCha20-Poly1305) to two recipients: the DRep's note key and the delegator's own note key, derived the same way from a stake key signature, so they can read their own note later.
-   The envelope (kind, version, recipient key ids, wrapped keys, nonce, ciphertext) goes to IPFS. The response anchors it like any rationale. Other tools see an encrypted document and should show it as such.
-   The DRep re-signs the same message to rebuild the key and reads notes in the browser. 1694.io's servers can never read a private note.

### What this means for earlier decisions

-   **No anonymous notes.** The response carries the stake credential by design. A note can be hidden; the author cannot.
-   **Redelegation.** A note sealed to the old DRep stays sealed to them. On redelegation we prompt the delegator to resend (a new response replaces the old); until then the new DRep sees the choice without the note.
-   **Moderation.** Public notes: rate limits, report and hide in our UI (the chain copy stays). Private notes: only the DRep can read them, so only the DRep can hide or report them.
-   **Sentiment keyword filters** on private notes run in the DRep's browser only.

**Main risk.** Any site that persuades a DRep to sign the exact same message learns their note key. The message text is unique to 1694.io and says so plainly, and a key can be rotated by publishing a version 2 key. Hardware wallet support for `signData` with a DRep key must be proven on Preview before we rely on it.

## 6. DRep vote and survey answer in one transaction

-   The vote transaction carries the votes (each with its CIP-100 rationale anchor) and a label 17 payload with the DRep's answer to each action's survey, role DRep, pointing at the same rationale.
-   For a survey linked by the action, the vote itself proves the answer (the CIP's mechanism B). This is also the only path for Plutus-script DReps, which helps the team and script DRep ticket later.
-   For our own or pinned surveys, the DRep key hash is added to required signers (mechanism A). The vote already needs that signature, so the DRep signs once.
-   Batching fills each transaction up to the maximum transaction size from live protocol parameters (16,384 bytes today) and splits the rest into further transactions.
-   Answering the survey is optional per vote and on by default.

## 7. Platform wallet and fees

[Spec 25](25-ballot-registration-and-voter-roles.md#6-fees) extends the same sponsored or self-paid fee choice and optional donation to pools and committee members (D14). Each sponsored transaction in a ballot counts separately toward the existing ten (D7). The wallet signing path below describes the original wallet roles; see spec 25 for other signing methods.

-   **Sponsored.** The backend builds the transaction with platform inputs and change, the wallet partially signs (CIP-30 `signTx` with partial signing) for the stake or DRep key, the backend adds the platform signature and submits.
-   **Pay yourself.** The person's own inputs pay. A donation output to the platform wallet is offered, preset to 2 ada and adjustable upwards, never below 2 when chosen. Sponsored transactions can carry the donation too.
-   **Limit.** Each wallet gets 10 sponsored transactions in total; from the 11th it pays its own fee. No epoch budget. If the platform wallet cannot cover a fee, the screen falls back to pay-yourself.
-   **Key.** One key pair held as a cluster secret, used only by the backend signer. Losing it means our surveys can no longer be cancelled; leaking it lets someone cancel our surveys and spend the wallet. Keep a small balance and top it up.

Typical cost: one response transaction is roughly 0.17 to 0.2 ada; batching several answers in one transaction costs little more than one.

## 8. Indexing every survey on db-sync

| Need | db-sync source |
|---|---|
| Definitions, responses, cancellations | `tx_metadata` where key is 17, decoded from the raw CBOR in `bytes`, not from `json` (byte strings lose fidelity there) |
| Mechanism A proof | `extra_key_witness` (required signers) |
| Mechanism B proof | `voting_procedure` |
| Action links | Action anchors through `voting_anchor` and the fetched document in `off_chain_vote_data` |
| Roles | DRep registrations, stake delegations to DReps, pool and committee tables |
| Snapshot at end epoch | DRep distribution and stake at the survey's end epoch |

Our tables hold surveys, questions, responses, cancellations, note-key announcements, and per response: counted or excluded, the reason, and whether it is the latest. Validation follows the CIP's implementation guide steps 1 to 13: check proof and role at inclusion, check again at the end epoch snapshot, latest response wins. Rolled-back transactions are removed and the affected surveys recomputed.

The Dingo and Adder experiment should index label 17 the same way. CIP-179 uses raw byte strings, the same kind of data that made Adder's PostgreSQL output silently drop events in #557.

## 9. Sentiment, results and alignment

[Spec 25](25-ballot-registration-and-voter-roles.md#76-network-sentiment-the-third-signal) adds one network aggregate per action (the committee sentiment) separate from the voting bodies’ tally. A pool also sees its eligible delegators’ sentiment and public notes, never private note text. Each panel names its measured base (D9, D11, D15, D16).

-   **DRep sentiment** counts responses from stake credentials delegated to that DRep: live delegation and stake while the survey is open, the end epoch snapshot after. Redelegating moves the signal automatically because delegation is looked up per credential.
-   **Public results** follow the CIP's output rules: answers per role with abstain counts first; stake weighting is labelled "1694.io weighting, stake at epoch N", never presented as a CIP-179 result.
-   **Alignment** compares each delegator's latest answer with their DRep's on-chain vote, only for actions where both exist, with "DRep did not vote" as its own figure.
-   **Export** includes role, credential, counted or excluded and the reason, as the CIP recommends.

## 10. Budget polls that start in GovTool

A poll whose origin is GovTool publishes to GovTool only, through the existing path (#386, #387, local registry in `LocalBudgetPollRegistry`), until GovTool supports CIP-179. Polls of any other origin use CIP-179.

## 11. DRep match and the directory column

**What it is.** For a signed-in delegator, each DRep's agreement with them: of the actions where the delegator signalled and the DRep voted, the share where the DRep voted the same way. Shown as "86%, 12 of 14".

-   **Rules.** At least 5 shared actions before a percentage is shown; below that the cell reads "3 shared, too few". Order by agreement only, nothing promoted. Abstain counts as a choice like Yes and No. The person's current DRep is marked.
-   **Voting Center.** A panel on the delegator's page lists the top matches. Redelegate opens a review screen first (delegation certificate, fee, what changes), never one click.
-   **Directory, [/en/dreps/list](https://preview.1694.io/en/dreps/list).** A Match column and a ninth sort option, "Match with me", next to the eight existing ones. (Drawn as two options, best first and lowest first, like the eight; [spec 22](22-voting-center-records-and-matching.md), decision 3.) Sorting by column heading works as for the other figure columns. DReps below 5 shared actions sort after all scored ones in either direction.
-   **Who sees it.** Only a signed-in delegator with at least one signal. Anyone else sees no column; a short line above the table says "Sign in and signal on actions to see how each DRep matches you." A `sort=match` link opened by someone not eligible falls back to the default sort.
-   **How it is served.** The match is per viewer, so the list API computes it from the session's stake credential (their signals joined with DRep votes on the same actions) and sorts on the server, keeping pagination correct. Public server-rendered pages never include it; the existing canonical rule already marks any non-default sort as noindex.

## 12. Risks

| Risk | Mitigation |
|---|---|
| CIP-179 is Proposed and on its fifth schema version | Pin version 5, store the version per row, plan a migration path |
| Hardware wallets and required signers or DRep `signData` | Prove on Preview with Ledger and Trezor before release, like #287 |
| Note key phishing | Unique message text, versioned keys, rotation |
| Platform wallet drained by spam | Only registered-DRep delegators, 10 sponsored transactions per wallet; watch the balance |
| Single platform key | Cluster secret, small balance, documented rotation |
| Competing surveys for the same action | Linked first, then pinned, then ours; source shown on every answer |

## 13. Build tickets, draft for approval

Titles, order and dependencies only. On your go, each gets the full Lido body (Big Idea, Details, Recommend tests, code references) from a code read, and is filed on the Development board.

| # | Kind | Ticket | Depends on | Column |
|---|---|---|---|---|
| 1 | Design | UI/UX: design the Voting Center: DRep queue, action review, sentiment panel, rationale and vote, delegator signal with the public-forever warning, sealed notes, match panel and directory Match column | none | To Do |
| 2 | API | Index every CIP-179 survey from db-sync: decode label 17, proof by required signers or vote binding, roles, latest wins, end-epoch re-check, rollbacks, exclusion reasons | none | To Do |
| 3 | API | Platform wallet and sponsored transactions: key as a cluster secret, build with platform inputs, partial signing, submit, 10 sponsored per wallet then pay-yourself, 2 ada or more donation | none | To Do |
| 4 | API | Pick or publish the survey for each action: linked, then admin pin, then our own after 6 hours, batched definitions, presentation document on IPFS | 2, 3 | To Do |
| 5 | Auth | #561 Sign in by governance role (filed) | none | To Do |
| 6 | Build | Delegator signal: choose, note, public-forever warning, batched response transaction, change, refusal states for ineligible wallets | 2, 3, 4, 561 | To Do |
| 7 | Build | Note keys: DRep and delegator note key from a signature, on-chain announcement, rotation | 3, 561 | To Do |
| 8 | Build | DRep-only notes: seal to two recipients, IPFS, read in the DRep's browser, resend prompt on redelegation | 6, 7 | To Do |
| 9 | Build | Sentiment panel: headcount and stake, participation, confidence, flags, trend, notes list and keyword filters | 2, 8 | To Do |
| 10 | Build | DRep queue and action review | 561 | To Do |
| 11 | Build | Rationale drafting published as CIP-100 on IPFS | 10 | To Do |
| 12 | Build | On-chain vote with the survey answer in the same transaction, confirmation, re-vote | 3, 4, 11 | To Do |
| 13 | Build | Batch voting up to the maximum transaction size | 12 | To Do |
| 14 | Build | Delegator record and alignment, with DRep did not vote as its own figure | 2, 12 | To Do |
| 15 | Build | Moderation: rate limits, report and hide for public notes; DRep hide and report for private notes | 6, 8 | To Do |
| 16 | Build | In-app notifications | 6, 12 | To Do |
| 17 | Build | DRep reply to delegators | 10 | To Do |
| 18 | Build | Public DRep scorecard | 14 | To Do |
| 19 | API | DRep match API: agreement per DRep for the signed-in delegator, minimum 5 shared actions, sortable and paged | 2, 561 | To Do |
| 20 | Build | DRep match panel in the Voting Center with the redelegate review | 19 | To Do |
| 21 | Build | Match column and Match with me sort on the DRep directory | 19 | To Do |
| 22 | Build | Constitutionality helper | 10 | To Do |
| 23 | Build | CSV export of signals, votes and exclusions | 2, 12 | To Do |
| 24 | Verify | Verify on Preview with real and hardware wallets: stake required signer, DRep signData, sponsored partial signing, sealed notes | 6, 8, 12 | To Do |
| 25 | Build | Translate the Voting Center strings and run the community review | all build tickets | To Do |
| 26 | Build | Team and script DReps: drafting and signing roles, native and Plutus script DReps (last) | 12, 13 | To Do |
| 27 | Build | Stake pool voters in the Voting Center | [spec 25](25-ballot-registration-and-voter-roles.md#7-stake-pools-and-committee-members) | To Do |
| 28 | Build | Constitutional committee voters in the Voting Center | [spec 25](25-ballot-registration-and-voter-roles.md#77-committee-members-that-are-a-group) | To Do |
| - | Future | [#562](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/562) Spec and design the survey module (filed) | 2 | Open |

[#561](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/561) also fixes a replayable sign-in: browser wallets sign the fixed text "Please verify your identity" with no challenge.

Built from the CIP-179 text (schema version 5) and the 1694.io code on release/2.0.0 at ff478331. No code changed.
