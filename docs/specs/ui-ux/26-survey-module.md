# 26 — Surveys: every CIP-179 survey, from reading to creating

| Ticket | Status | Code baseline | Design source |
| --- | --- | --- | --- |
| [#562](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/562) | Section 6.1 sort order implemented in [!1254](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/1254); the one-page survey (6.2, 10.4, 11) in [!1613](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/1613); the result-first page (6.2, 10, 11) in [!1639](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/1639) | `b6c0d136a` for list ordering; `1ab2b7914` for the one-page survey; `018c0b6b8` for the result-first page; `89738a5` for the original design | [Penpot: 42 Surveys](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28) |

Original design: a survey module on [CIP-179](https://cips.cardano.org/cip/CIP-0179) so anyone eligible can read, answer, create, cancel and link any on-chain survey, not only the Yes/No/Abstain signal the Voting Center uses. Written 13 December 2026 against `dev` at `89738a5` and the CIP text at commit [`8e0fe4f3`](https://github.com/cardano-foundation/CIPs/tree/8e0fe4f3f4/CIP-0179) (8 December 2026, schema version 5, status Proposed). No code changed.

It builds on [spec 19](19-voting-center.md) (CIP-179 in the Voting Center: sections 3, 4, 7, 8 and 9), [spec 21](21-voting-center-delegator.md) (the answer card, review, fees, donation and every signing outcome), [spec 25](25-ballot-registration-and-voter-roles.md) (pools and committee members: sign-in and the three ways to sign), [spec 09](09-budget-proposals.md) section 12 (the budget poll response card) and the gateway reader of [`gateway-action-surveys.md`](../gateway-action-surveys.md).

**Penpot:** file [`1694.io — 42 Surveys`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28), page `42 Surveys`, 486 boards in 52 families, revision 117, linked to the shared library. Board names end in `— width — theme`; language boards add ` · de`, ` · ja`, ` · sw`, ` · vi` or ` · zh` before the width. Section 21 lists every family. Every survey, person, credential, action and figure on the boards is invented; each board says so in a note under the page.

**Blocker cleared.** The ticket was blocked by an indexer of every label 17 survey. The gateway now serves it: `/api/v2/governance/surveys`, `…/{tx_hash}/{index}`, `…/responses`, `…/cancellations` and `…/malformed`, with validity, `invalid_reason`, per-response `counted`, `is_latest`, `exclusion_reason` and `phase` (`provisional` or final). 1694.io keeps no poll state of its own ([`DropPollState`](../../../backend/src/migrations/1797000500000-DropPollState.ts)).

## 1. Scope

**In.** Listing every survey on the network; the survey page; all seven question types shown, answered and tallied; external-content mode; sealed responses (Drand `tlock`); answering as each of the five roles; the invalid cases and the state each one shows; results following the CIP's output rules, with 1694.io's weighting kept apart; responses and export; creating a survey, who may and who pays; cancelling by the owner; linking a survey to a governance action through the action's CIP-108 anchor; how the GovTool budget polls and the Voting Center surveys sit inside the module; the version pinned and how a later one is migrated; shared test vectors.

**Out.** Writing or submitting a governance action (1694.io does not author actions; section 13 gives the proposer what to put in their anchor). The Voting Center's own screens (specs 20 to 25), which keep working as they are. CIP-8 message-signed responses and calidus keys, which the CIP itself defers. Native-script and Plutus-script respondents answering from the module (section 8.1).

## 2. What exists and is reused

| Need | Reused | Changed here |
|---|---|---|
| Shell, header, footer, parts, dialogs | Spec 03 and the shared library | One entry in the Proposals menu (D1). No new library part is added; candidates are listed in section 18 |
| Reading surveys | `GatewaySurveys` ([`gateway-surveys.ts`](../../../backend/src/action-surveys/gateway-surveys.ts)): owned, linked, details, responses; hash-checked content documents | New reads: every survey, filtered; per-survey tally; cancellations; malformed (section 16) |
| Encoding label 17 | The helpers of [`cip179-metadata.ts`](../../../backend/src/action-surveys/cip179-metadata.ts), the definition encoder of [`definition-transaction.ts`](../../../backend/src/action-surveys/definition-transaction.ts) and the response encoder of [`delegator-signal-metadata.ts`](../../../backend/src/voting-center/delegator-signal-metadata.ts) (single choice only) | Every question and answer type, sealed ciphertext pass-through, cancellations. Two helper fixes: integers beyond 32 bits, and anchor text chunked by bytes instead of characters |
| Answer card, review, fees, donation, signing outcomes | Spec 21 sections 5, 8 and 9; [`#575`](../575-voting-center-fees.md) fee service, `SubmissionOutcome` | Words name a survey instead of an action; the fee rule of D4 |
| Signing as a pool or committee member | Spec 25 sections 7.2 to 7.4: Cardano Signer, browser wallet, `cardano-cli` witness | Offline signatures work only inside a vote batch today (`role_vote_batch_required`); answers, creation and cancellation need a metadata-only path with the same three methods |
| Signing as a DRep or stakeholder | #561 role sign-in, CIP-95 | The `delegator` session admits only wallets delegated to an active DRep and re-checks it on every request. Module surveys need the CIP's Stakeholder rule (any stake key with delegated stake, to a pool or a DRep): a separate rule for survey routes, section 16.2 |
| Rationale and presentation documents on IPFS | [`IpfsService`](../../../backend/src/ipfs/ipfs.service.ts); the CIP-100 document builder of the team vote rationale (`TeamVoteService.rationale`), as in [#334](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/334). The Voting Center's public signal note is not a CIP-100 document and is not reused | A presentation document (CIP-179 JSON profile) |
| Weighting by stake | DRep and pool stake at an epoch from the gateway (`drep-distribution/{epoch}/dreps`, `spo-distribution/{epoch}`); live stake in [`gateway-live-stake.ts`](../../../backend/src/governance/gateway-live-stake.ts) | Stake per stake credential at an epoch is missing (section 16.1) |
| The budget poll | [`LocalBudgetPollRegistry`](../../../backend/src/actions-proposals/budget-poll-registry.ts), [`PollResponse.tsx`](../../../frontend/src/components/proposals/PollResponse.tsx), [`useProposalPollTally`](../../../frontend/src/hooks/useProposalPollTally.ts) | Becomes one source of the module (section 5) |

## 3. Decisions

All 21 were approved as drawn by Darlington on 13 December 2026. The boards and the build tickets follow them.

| # | Question | Proposed | Why |
|---|---|---|---|
| D1 | Where surveys live | `/[locale]/cardano-governance-surveys`, the third entry of the **Proposals** menu, after **Governance actions** | Surveys are public governance data like actions and budget proposals, which share that menu; the header gains no item; the path follows the other `cardano-governance-*` pages |
| D2 | Who may create a survey | Anyone signed in, in any role, including a plain wallet (Keyholder) | The CIP lets any key or native-script credential own a survey; restricting it would be 1694.io's rule with no basis in the standard |
| D3 | Who pays to create | The creator, always. A donation is offered and never pre-ticked | A definition can fill a transaction; sponsoring it invites spam on the platform wallet |
| D4 | Who pays to answer | The Voting Center rule and counter: the platform wallet pays the first 10 transactions per role and credential (`FeeStore.quota`), counted together with the Voting Center, for DRep, stake pool and committee member answers and for stakeholders delegated to a DRep, whose answers draw on the same stake credential's Voting Center (`delegator`) count. Keyholders, and stakeholders delegated only to a pool, pay their own | One counter is easier to explain and to defend; sponsoring roles that need no DRep delegation would open the wallet to anyone, since a new stake key costs only its deposit |
| D5 | Which key owns a new survey | The key of the role the creator is signed in with, named on the review: "Only this key can cancel the survey" | The owner must be proven when publishing; using the signed-in key needs no extra step. Native-script owners (teams) are later |
| D6 | The CIP's output | Per role, one per credential, with every question's abstain count. Always shown beside the weighted figure (D7) | The CIP says weighting is out of scope and must not be presented as its result |
| D7 | 1694.io weighting | Offered as a switch on the results: **One per credential**, **By stake** (the first view, set by Darlington 2026-12-22), **By square root of stake**. Every weighted view is labelled "1694.io weighting" with its snapshot epoch | The ticket names stake and quadratic; both use the same snapshot and are cheap once stake is read |
| D8 | Results of an open public survey | Shown, labelled "Counted so far · provisional", re-verified at the end epoch | The answers are already public on chain; hiding them only on 1694.io protects nothing |
| D9 | Sealed surveys: which Drand chain and round | Drand **quicknet** only (chain hash `52db9ba7…4e971`, a round every 3 seconds). The builder sets the reveal round to the first round after the end of the end epoch; the creator may choose a later reveal, never an earlier one | One pinned chain keeps decryption checkable; revealing before the close would leak answers while people can still answer |
| D10 | A respondent's own sealed answer | Kept in their browser only and shown as "Your sealed answer, kept in this browser" until the reveal | Nobody, not even the respondent, can read the ciphertext before the round; a local copy is the only way to show it |
| D11 | Who decrypts sealed answers | The gateway, once the round is published; 1694.io shows them as soon as the gateway does | Anyone can decrypt after the round; doing it where answers are validated keeps one count for every reader |
| D12 | Which surveys are listed | Every valid survey from any tool, including 1694.io's Voting Center surveys. Invalid definitions are listed under **Not valid** with the reason; unreadable payloads are not listed | It is a public record; the app keeps no state that could hide one (no moderation in this release, section 19) |
| D13 | External content | The builder switches to external-content mode by itself when a label exceeds 64 bytes or the definition does not fit; the document goes to IPFS through `IpfsService` | Labels are counted in bytes, so a Japanese label overflows at about 21 characters |
| D14 | Custom questions (tag 0) | Shown with their method document; 1694.io does not answer or tally them. A survey with a **required** custom question cannot be answered on 1694.io; an optional one is left out (an abstain) and the form says so. The builder does not offer the custom type | A custom method's answer format is defined only by its document; 1694.io cannot validate it |
| D15 | Answering a Voting Center survey | From the survey page, **Answer in the Voting Center** opens the existing flow | One path for those surveys keeps the delegation rule of spec 19 and the shared ballot |
| D16 | GovTool budget polls | Listed among surveys with the source **GovTool · off chain**, answered through the existing budget poll card, which becomes the module's single-choice card | Section 5: one module with sources, not two features |
| D17 | Changing an answer | Allowed until the end epoch; the newest answer counts and the earlier one shows as replaced | The CIP's deduplication: latest valid response per survey, role and credential |
| D18 | Rationale with an answer | Optional on public surveys, up to 5,000 characters, a public CIP-100 document on IPFS anchored in response key 5. Not offered on sealed surveys: "A rationale is not offered on sealed surveys: it would be public before the answers open" | The same limit as Voting Center notes; a rationale is plain text on IPFS and would reveal a sealed answer early |
| D19 | Version | Schema version 5 is pinned. Any other version is listed as **Unsupported version N**, shown read-only and not tallied. 1694.io creates version 5 until the migration of section 15 | CIP-179 is Proposed and has changed incompatibly four times |
| D20 | Stake of a stakeholder | For **By stake**, a stake credential weighs what it adds to DRep voting power at the epoch: its UTxO stake plus rewards, whether delegated to a DRep, a pool or both. db-sync's `epoch_stake` holds only pool-delegated stake, so the gateway computes it (section 16.1) | Using `epoch_stake` would give a stake key delegated only to a DRep zero weight |
| D21 | Sealed surveys from other tools | Opened when their Drand chain is one the gateway can read beacons for (the League of Entropy chains at `api.drand.sh`); otherwise shown as "Sealed with a Drand chain 1694.io cannot read; its answers stay closed here" | 1694.io creates on quicknet only (D9) but must read what others create |

## 4. Where it sits

| Route | What it is | Who |
|---|---|---|
| `/[locale]/cardano-governance-surveys` | The list (section 6.1) | Everyone |
| `/[locale]/cardano-governance-surveys/{tx_hash}/{index}` | One survey on one page: results, **Who answered** and **On-chain record** (section 6.2) | Everyone; answering needs a sign-in |
| `/[locale]/cardano-governance-surveys/new` | The builder (section 12) | Signed in |
| `/[locale]/cardano-governance-surveys/link` | The link kit and **Check an anchor** (section 13) | Everyone |

- **Navigation.** **Surveys** is the third entry of the **Proposals** menu, after **Governance actions**, in the header, the phone menu and the footer (D1). Breadcrumbs: Home › Surveys › {survey title}.
- **Action page.** A **Surveys** section under the tally lists every survey linked to the action through its anchor (section 13.4), each with its question count, roles, close and a link. The Voting Center survey of the action is one of them, marked "Used by the Voting Center".
- **Budget proposal page.** The poll card is unchanged on the page; it is the module's card with the GovTool source (section 5).
- **Account menu.** No new item. A signed-in creator finds their surveys with the list filter **Created by me**.

## 5. One module, three sources

Everything a reader sees about a survey comes from one read model: a survey, its questions, its responses, its tally and its source. Three sources feed it.

| Source | What it is | Answer path | Tally |
|---|---|---|---|
| **CIP-179** | Any label 17 survey, from any tool: Civitas Explorer, DRepTalk, 1694.io's builder | The module's answer form (section 8) | From the gateway's counted responses |
| **1694.io Voting Center** | Surveys owned by the platform key, one per action (spec 19 section 4) | **Answer in the Voting Center** (D15) | The same as CIP-179; the Voting Center's sentiment panels keep their own rules |
| **GovTool budget poll** | Budget proposal polls published to GovTool as signed messages, not on chain (spec 19 section 10) | The budget poll card of spec 09 section 12, now the module's single-choice card with a GovTool adapter | `useProposalPollTally` and the stored snapshot of spec 09 section 13 |

**How the budget polls sit inside.** The module defines a `SurveyProvider` (the name `SurveySource` is taken by [`action-survey.store.ts`](../../../backend/src/action-surveys/action-survey.store.ts)) with four operations: list, read, answer and tally. The GovTool adapter wraps `LocalBudgetPollRegistry` and GovTool's poll service; the CIP-179 adapter wraps `GatewaySurveys` and the label 17 builder. The budget poll card renders a single-choice question from either adapter, so when GovTool supports CIP-179 the poll's source changes and the card does not. Until then a GovTool poll is listed with the badge **GovTool · off chain**, its question and options, and "Answer on the proposal page", never with an on-chain answer form. Its rules stay those of spec 09 (change and withdraw while open, snapshot at the close) and are not replaced by CIP-179's.

## 6. Reading

### 6.1 The list

**16 December 2026, Darlington Kofa ([!1254](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/1254)).** The page requests newest publications first so readers can find a survey just published. This replaces closing soonest as the page default, not the API default.

Title **Surveys**, one sentence: "Surveys and polls recorded on Cardano under CIP-179, from any tool. Anyone can read them; who may answer is set by each survey." Then **Create a survey**.

- **Filters:** status (**Open**, **Closed**, **Sealed, waiting to open**, **Cancelled**, **Not valid**), who may answer (the five roles), **Linked to an action**, source (**Any tool**, **1694.io Voting Center**, **GovTool budget polls**), **Created by me** when signed in. Search by title. Order: newest published (default), closing soonest, most answers.
- **Each row:** title (or "Untitled survey" in italics when an external document has not loaded), source badge, roles as words ("DReps, stake pools"), question count and types ("3 questions: ranking, points, rating"), status and close ("Open · closes at the end of epoch 616, in 22 days"), answers counted so far, sealed or public, linked actions count.
- **States:** loading rows; empty ("No survey matches these filters" with **Clear filters**); gateway unavailable ("Surveys cannot be read right now. Nothing is wrong with the surveys themselves; the chain reader did not answer." **Try again**), never shown as "no surveys".

### 6.2 The survey page

**Header facts**: title; description; status badge; "Who may answer" (roles in words, with "Your role: Stakeholder" when signed in); "Closes" (end epoch, date estimate, time left); "Answers" (**Public** or **Sealed until** date and round); "Owner" (credential, with a DRep, pool or committee name when 1694.io knows one; "1694.io Voting Center" for the platform key); "Linked to" (actions, section 13.4); "Recorded in" (transaction and index, copy). Where each one sits is set out below.

**The page opens on its result** (design B, chosen by Darlington 2026-12-23; replaces the side rail of 2026-12-22). In order:

1. Status, close date and time left; the title; the description in full; **Read the governance action** when the survey serves one: the action a Voting Center survey is about, over any other action that links it. A Voting Center survey is titled by that action's own name (`action_title` on the read API), and by the read API's full title when the name cannot be read. The answer button, or the reason it is not offered, sits beside the title on desktop and under it on a phone.
2. The results, one card per question (section 10). A survey's only question is always open and has no number: the question, then its result in one sentence as the headline.
3. **How answers are counted**, folded: what is counted, the count switch (section 10.4) and the tally CSV.
4. **Who answered** (section 11), with **About this survey** beside it: closes, who may answer, your access, linked actions.
5. **On-chain record**, folded: spec version, owner, reference, link kit, question methods, raw JSON and CBOR, and the content anchor with its hash check. It is open when the survey cannot be interpreted.

A survey with more than four questions opens the first card and folds the rest to one line per role ("DReps: East leads with 66.7%"), with **Open all questions**. When there are no figures to show, the questions and their options are listed as asked.

**Answering is unchanged** by this layout. **Answer this survey** opens the form of section 8.2 above the results, with the header facts in a row above the form. A sent answer opens its own confirmation page (#820), and **Who answered** shows its receipt once it is on chain.

| State | What the page shows |
|---|---|
| Open, public | Questions, **Answer this survey**, results labelled provisional |
| Open, sealed | Questions, **Answer this survey**, Results says "Answers are sealed until {date}, Drand round {n}. {k} sealed answers received so far; each was checked for its signer and role. Nobody can read them before then, including the owner and 1694.io" |
| External content verified | As above; Definition says "Presentation text from {URI}, hash matches" |
| External content unavailable | Prompts and labels replaced by "Question 1", "Option 1"… in italics, with an alert: "The survey's text is stored off chain and could not be loaded. Answers and results still work, by number." The form is offered; the review lists choices by number |
| External content does not match | Same as unavailable, with "The text at {URI} does not match the hash recorded on chain, so it is not shown." |
| Closed | Final results (once the gateway has re-checked roles at the end epoch); no answer button; "Closed at the end of epoch 613" |
| Closed, not yet final | "Closed. Results are being checked: roles are re-verified at the end of epoch 613" |
| Cancelled | Badge **Cancelled**, "Cancelled by its owner on {date} (transaction …). None of its answers are counted." The results show no tally; **Who answered** still lists them, each "Not counted: survey cancelled" |
| Unsupported version | "This survey uses CIP-179 version {n}. 1694.io reads version 5, so it is shown as recorded and not counted." Questions not rendered; Definition shows the raw payload |
| Not valid | "This survey is not valid under CIP-179: {reason in words}. Answers to it are not counted." Reasons in words for every gateway `invalid_reason` (section 16.3) |
| Gateway unavailable | As in the list, on the page body; the header is not drawn from cache |

## 7. The seven question types

Every question shows its number, its prompt, a **Required** badge when `required` is set, and under the prompt the rule in words. Options are listed in on-chain order; the order is never shuffled (the CIP keys answers by index).

| Tag | Type | Rule shown under the prompt | Answer control | Errors in the form | Result |
|---|---|---|---|---|---|
| 0 | Custom | "Answered in a format defined by {method document}" | None on 1694.io (D14); link to the method document | "1694.io cannot answer this question" | Answer count only, and the raw values in Who answered |
| 1 | Single choice | "Choose one" | Radio list | — | Bar per option: count and share of those who answered; abstain count |
| 2 | Multi-select | "Choose {min} to {max}" / "Choose up to {max}, or none" when min is 0 | Checkboxes and, when min is 0, **None of these** (a deliberate answer, not abstain) | "Choose at least {min}" · "Choose at most {max}" | Bar per option: share of answering respondents who chose it; **None of these** count; abstain |
| 3 | Ranking | "Rank {min} to {max}, most preferred first" | Two lists: **Your ranking** (numbered) and **Not ranked**. Each option has **Add**, **Move up**, **Move down**, **Remove** buttons; dragging is an extra, never the only way | "Rank at least {min}" · "Rank at most {max}" | First preferences per option; how many ranked each; a pairwise table ("{A} ranked above {B} by 41 of 63") under **Show head-to-head** |
| 4 | Numeric range | "A whole number from {min} to {max}, in steps of {step}" | Number field with − and +, stepping by `step` | "Enter a number from {min} to {max}" · "Use a step of {step}: {nearest lower} or {nearest higher}" | Count, median, middle half, lowest and highest; a histogram with up to 20 bins |
| 5 | Points | "Share exactly {budget} points" | A number field per option, a live line "Allocated 80 of 100 · 20 left" | "Allocate exactly {budget} points. You have {n} left" / "{n} too many" | Total points per option, share of all points, how many gave each option any points |
| 6 | Rating | "Rate each option from {low} to {high}" / with labels: "Rate from {worst} to {best}". With `require_all`: "Rate every option" | A row of radio buttons per option, labels as written | "Rate every option ({n} left)" | Per option: average (numeric scales) or median label (label scales), how many rated it, a small distribution bar |

**Required and abstain.** A question that is not required has **Skip this question** under it; skipping is an abstain and the review lists it as "Skipped (counted as an abstain)". A required question cannot be skipped and the review cannot be reached until it is answered. A survey whose every question is skipped cannot be sent: "Answer at least one question, or leave without answering. Not answering at all is not an abstain."

## 8. Answering

### 8.1 Who may answer, and with which key

| Role | Proven by | Sign-in | Signing an answer | Notes |
|---|---|---|---|---|
| DRep | The DRep key in the required signers | #561, DRep key | Browser wallet (CIP-95) | Script DReps answer only with their vote, in the Voting Center (mechanism B); the module says so |
| Stake pool | Cold key in the required signers | Spec 25 section 7.3 | Spec 25 section 7.4, three ways, through a metadata-only signing path (section 2) | |
| Committee member | Hot credential in the required signers | Spec 25 section 7.3 | Spec 25 section 7.4 | Script hot credentials use spec 24's collection page |
| Stakeholder | Stake key in the required signers, stake delegated | Stake key; the survey routes use the CIP's rule (any stake key with delegated stake), not the Voting Center's "delegated to an active DRep" session rule (section 16.2) | Browser wallet | The Voting Center keeps its own rule for its own surveys (D15) |
| Keyholder | A payment key in the required signers | **New:** sign-in with a payment key (section 16.2) | Browser wallet | No registration needed; anyone with a wallet |

**Choosing the role.** A survey offers **Answer this survey** only to a session whose role is eligible. A wallet holding several eligible roles sees **Answer as**: one radio per eligible role the wallet has verified, with "Each role answers separately; you can answer once as each". A role that is held but not signed in shows **Sign in as {role}**.

**Not eligible.** "This survey is for DReps and stake pools. You are signed in as a stakeholder." Then the eligible roles the wallet could sign in as, or none. No form.

### 8.2 The form and the review

The questions become the form (section 7). At the end, **Add a rationale** (D18), then **Review**. The review dialog follows spec 21 section 8:

- What is sent: each question with the answer in words, skipped questions named.
- **Answering as** the role and credential.
- **Public:** "Your answers and your {credential} are recorded on Cardano for good. Anyone can read them. You can send a new answer until the survey closes; the newest one counts, and the earlier one stays visible on chain as replaced."
- **Sealed:** "Your answers are locked until {date} (Drand round {n}). Then anyone can read them, for good, with your {credential}. Until then nobody can, not even you: 1694.io keeps a copy in this browser so you can see what you sent."
- Fees: who pays (D4), the donation (never pre-ticked), the summary line.
- **Sign and submit**.

### 8.3 Outcomes

Every state of spec 21 section 9, with "answer" for "signal": preparing, waiting for signing, declined, could not be signed, not accepted by the network, submitted, not confirmed in time, confirmed, sent and not counted yet, counted. Two of the module's own:

| State | What it says |
|---|---|
| Counted, then changed | "Your answer of {date} counts. It replaced your answer of {date}." **Change answer** stays until the close |
| Sent but excluded | The gateway read it and did not count it: "Your answer was recorded on chain but is not counted: {reason in words}." With what to do, per reason (section 8.4) |

### 8.4 The invalid cases and what each shows

1694.io's form prevents every malformed answer it can, so most reasons appear for answers sent by other tools, or when something changes between review and inclusion. Each has words for the form (before sending), for the respondent (after), and for the Responses list (everyone).

| Gateway reason | In the form, before sending | Respondent, after | Responses list |
|---|---|---|---|
| `role_not_eligible` | Not eligible panel (8.1) | — | "Not counted: role not allowed to answer this survey" |
| `after_end_epoch` | **Survey closed while reviewing**: "This survey closed at the end of epoch {n}. Nothing was sent." | "Your answer reached the chain after the survey closed, so it is not counted" | "Not counted: sent after the survey closed" |
| `survey_cancelled` | "This survey was cancelled by its owner. Nothing was sent." | "The survey was cancelled; no answer to it is counted" | "Not counted: survey cancelled" |
| `missing_required` | Inline, on each unanswered required question: "This question is required" | — | "Not counted: a required question was not answered" |
| `wrong_answer_tag`, `answer_shape_mismatch`, `unknown_question`, `duplicate_question`, `invalid_option` | Cannot happen from the form | — | "Not counted: the answer does not match the survey's questions ({detail})" |
| `selection_count`, `numeric_out_of_range`, `numeric_step`, `points_budget`, `rating_out_of_scale`, `rating_incomplete` | Inline errors of section 7 | — | "Not counted: {question n}: {rule in words}" |
| `no_proof` | Cannot happen from the form | — | "Not counted: the signer of the transaction is not the answering credential" |
| `role_not_held` | Session re-check before building: "This wallet is no longer a registered {role}" | "When your answer was recorded, this credential was not a registered {role}" | "Not counted: not a {role} when answered" |
| `sealed_not_revealed` | — | "Sealed until {date}. Your copy in this browser:" | "Sealed until {date} · signer and role checked" (not an exclusion in words) |
| `sealed_unreadable` (new, section 16.1) | — | "Your sealed answer could not be opened after the round, so it is not counted" | "Not counted: the sealed answer could not be opened" |
| `role_lost_at_end_epoch` | — | "Not counted: at the end of epoch {n} this credential was no longer a {role}. The CIP checks every role again when the survey closes" | "Excluded at the close: no longer a {role} at the end of epoch {n}" |
| `unsupported_version`, `malformed`, `self_reference`, `survey_not_found`, `survey_invalid` | — | — | Listed under **Unreadable answers** with the reason; not linked to a respondent |

A respondent who loses their role at the end epoch is shown, never silently dropped: the row stays in Who answered with **Excluded at the close**, and the results header gives the count: "12 answers excluded at the close because the role was no longer held."

## 9. Sealed surveys

- **Encrypting.** In the browser, with `tlock-js` against quicknet: plaintext is the canonical CBOR of the answer items, right-padded with zero bytes to `padding_size`; the ciphertext is the raw, de-armored bytes, chunked into 64-byte strings. The server builds the transaction around the ciphertext and never sees the answers.
- **Padding.** The builder sets `padding_size` to the largest possible encoded answer to the survey, rounded up to 64 bytes, so every answer has the same length and its size says nothing about its content.
- **Before the round.** Results: count of sealed answers received, by role, each checked for proof and role; no tally. Responses: each row "Sealed until {date}". The respondent's own browser copy is shown only to them, on that browser (D10). Changing a sealed answer sends a new ciphertext; the newest counts.
- **After the round.** The gateway decrypts and validates each answer (D11). Until it has, the page says "Opening the sealed answers: the Drand round was published on {date}". A ciphertext that cannot be opened is excluded as `sealed_unreadable`; one that opens to an invalid answer is excluded with that answer's reason.
- **Rationale.** Not offered on sealed surveys (D18).
- **Other chains.** D21.
- **Drand unavailable.** "The Drand network has not published round {n} yet, or 1694.io cannot reach it. Sealed answers stay closed until it can." Never shown as no answers.

## 10. Results

### 10.1 What comes first

The CIP's output: per role, how many answered, and per question the result and the abstain count. Each role is its own row or section inside each question; there are no role tabs. Roles are never summed into one figure, because the CIP gives them no common unit. Roles nobody has answered as share one line: "No answers counted from DReps and stake pools."

Under **How answers are counted**, one line on what is counted: "Latest answer per credential and role · {n} answers counted · {k} not counted (see Who answered)". While open: "Counted so far · provisional. Roles are checked again when the survey closes." After the close: "Final · roles re-checked at the end of epoch {n}."

Non-participants are never shown as abstaining: abstain is "answered the survey and skipped this question".

### 10.2 Per type

Section 7's Result column. A single choice also says its result in words: "“No” leads among DReps and stakeholders. “Yes” leads among stake pools.", "Tied among DReps.", or "One answer counted: “No”." The words follow the chosen count. Up to four short options are shown as one table, a row per role with its share, its count and, from 768px, a stacked bar. Longer or more options keep the bar chart per role.

Every chart has a table equivalent under **Show as table**, and every bar carries its number in text.

### 10.3 States

Loading; no answers yet ("No answers counted yet"); provisional; final; not yet final after the close; sealed and closed; sealed and opening; cancelled (no tally); unsupported version (no tally); gateway unavailable.

### 10.4 1694.io weighting

A switch under **How answers are counted**, **Count: One per credential · By stake · By square root of stake** (D7). It opens **By stake** when a role that may answer can be weighed, otherwise **One per credential**. If stake cannot be read, the page opens on **One per credential** and says so; choosing **By stake** then shows the failure. A weighted view:

- adds one banner under the questions: "1694.io weighting, not a CIP-179 result. {measure} at epoch {n}." While open, `n` is the current epoch and "live"; after the close, the end epoch snapshot;
- puts the weighted figure first and draws the bars and the folded findings from it, with the counts beside it, never left out. Per type: single choice, multi-select and ranking first preferences as weighted shares; points as points times weight, as shares of the weighted total; numeric range as the weighted median and weighted mean; rating as the weighted average per option; custom not weighted.

| Role | Measure for "By stake" |
|---|---|
| DRep | Voting power (delegated stake) |
| Stake pool | Active stake |
| Committee member | Not weighted: one per member, said in the banner |
| Stakeholder | What the stake credential adds to DRep voting power at the epoch (D20) |
| Keyholder | Not weighted: a payment key's balance is not a governance measure, said in the banner |

**Tally API.** `GET /surveys/:tx/:index/tally?count=stake|sqrt` adds `weighted` to each role and a `weighting` object to supported questions when weighted results are available. The existing per-role count, per-question abstain count and `figures` are unchanged. The object contains `measure` (`stake` or `sqrt`), `source` (the role’s measure), `epoch`, and `live`; use them for the banner. With no `count` parameter the response is unchanged. Before reveal or for invalid/cancelled surveys, the endpoint adds no figures. Custom questions never have a `weighting` object.

Shares (`shares[].share`), means (`mean`) and rating averages (`averages[].average`) are exact fractions with string `numerator` and `denominator`. A zero denominator returns `null`. Multi-select divides by the weight of all respondents who answered the question, including an explicit empty selection. The median (`median`) is an integer string or `null`; an exact half uses the lower value. An absent credential in a completed snapshot contributes zero weight; an unavailable snapshot makes the weighted request return 503, not zero. The normal counts request is unaffected.

### 10.5 Export

**Download responses CSV** in Who answered and **Download tally CSV** under **How answers are counted**. One row per response, including excluded and replaced ones: survey reference, role, credential kind and hash, transaction, slot, position, counted or excluded, exclusion reason (the gateway's name and the words), latest or replaced, phase, and one column per question with the answer as recorded (option indices and labels). Sealed answers before the round: the ciphertext's hash only. A second file, **Tally CSV**, has the per role, per question figures of section 10.2, plus weighted shares when a weighted view is on, with the measure and epoch in the header row.

## 11. Responses

One row per response at every width: name or short credential, role, when, and status. With one question the row shows the answer itself, and the status only when the answer is not counted; the signed-in credential's rows say **You**. The statuses are **Counted**, **Replaced**, **Not counted**, **Sealed**, **Excluded at the close**. A row opens to the reason it was not counted, every answer in full, the rationale link, the credential and the transaction. Filters, behind **Filter**, which counts the ones in use: role, status, reason. A count of rows per reason sits above the list. **Unreadable answers** (section 8.4, last row) are a separate list under it.

## 12. Creating a survey

**Create a survey** opens a five-step page with a progress line and a size meter that stays in view: "Survey size {n} of {max} bytes available in one transaction". `{max}` is the live `max_tx_size` protocol parameter (16,384 bytes on mainnet today) minus the rest of the transaction as built (inputs, outputs, the owner as required signer, witnesses); the boards show about 15,800. The build route measures the real transaction and refuses one that does not fit, whatever the meter said.

1. **About.** Title and description. Both may be longer than 64 bytes: they are stored in 64-byte pieces, and the counter says so ("214 bytes, stored in 4 pieces"). Only option labels are capped, at 64 bytes each ("18 of 64 bytes"). The text moves to the external document only when a label is over 64 bytes or the survey does not fit (D13).
2. **Who may answer.** Five checkboxes with what each role proves and with which key ("Stakeholders: anyone whose stake key is delegated"). At least one.
3. **Questions.** **Add a question** offers the six built-in types with one line each (custom is not offered, D14). Each question has its prompt, options (at least two; each counted against 64 bytes), its type's settings with the CIP's limits enforced as you type (min ≤ max ≤ number of options; a positive step; a positive budget; a scale of at least two levels), **Required**, and for ratings **Every option must be rated**. Questions can be moved up and down and removed.
4. **Closing and answers.** End epoch, with its estimated date, at least one epoch after the current one. **Public** or **Sealed until the close**, with "Sealed: answers are locked with Drand timelock encryption and open for everyone after the close. Choose a later opening date if you want" (D9).
5. **Link to an action** (optional). "This survey will be linked by a governance action I will propose." Section 13.

**Review.** The survey as respondents will see it; the owner key (D5); the definition's size; **External text**: "Some labels are too long to store on chain, so the survey's text goes to IPFS and only its hash is recorded" (D13) with the document's size; the fee, paid by the creator (D3), and the donation. **Sign and publish**. Outcomes as in section 8.3, ending in **Survey published** with its address, **Copy link**, and, if linked, the link kit.

**Too large.** When even the external mode does not fit one transaction: "This survey does not fit in one transaction ({n} of {max} bytes). Remove questions or options." Publish is disabled.

## 13. Linking a survey to a governance action

### 13.1 The rule

An action links a survey through `body.cip179` inside its CIP-108 anchor, with the CIP-179 `@context` terms, and the survey's end epoch must equal the action's expiry epoch. The survey must exist on chain before the anchor is written, so the proposer creates the survey first.

### 13.2 In the builder

Ticking **This survey will be linked by a governance action I will propose**:

- fixes the end epoch at "the epoch you submit the action in + {gov_action_lifetime}" from the live protocol parameters, shown as "Submit your action during epoch 612 (until {date}). Its expiry, and this survey's close, will be epoch 618";
- warns: "If the action is submitted in a later epoch, its expiry will not match and the link will not count. The survey will still be valid on its own";
- after publishing, shows the **link kit**: the `body.cip179` object filled in, the `@context` to use ([`cip-0179.common.jsonld`](https://github.com/cardano-foundation/CIPs/blob/master/CIP-0179/cip-0179.common.jsonld), whole, not alongside the CIP-108 context), **Copy** for each, and "Then publish your anchor and submit the action with your usual tool (for example GovTool)".

### 13.3 Check an anchor

At `/cardano-governance-surveys/link`: paste an anchor URL, and optionally its hash and, once submitted, the governance action id (nothing finds an action from its anchor URL). 1694.io fetches it through the safe metadata fetcher and reports, item by item: the hash matches; the `@context` maps every `cip179` term (an unmapped term is dropped from the signed body); `kind` is `survey-link`; the survey exists and is valid; `surveyIndex` is present (a missing index is a broken link, never index 0); and, when an action id is given, the survey's end epoch equals the action's expiry; without it that line reads **Not yet: add the action id once it is on chain**. Each line is **Pass**, **Fail** with what to change, or **Not yet** (before submission).

### 13.4 On the action page and the survey page

- Action page, **Surveys** section: every survey whose link to this action is valid. A link that fails is listed under it in words: "{survey} is named in this action's anchor but is not linked: its close (epoch 617) is not the action's expiry (epoch 618)". When several valid surveys link one action, all are listed (the Voting Center's rule of picking none when several qualify is its own, spec 19 section 4).
- Survey page, **Linked to**: each action, with whether the vote binding is still possible ("Votes on this action can carry an answer until it closes").

## 14. Cancelling

Offered only to the owner, signed in with the owner's key, before the end epoch: **Cancel survey** on the survey page.

- **Dialog:** "Cancel this survey?" — "Once cancelled, none of its {n} answers are counted, now or later, and it cannot be reopened. The survey and its answers stay on chain, marked cancelled." The owner key is named; the person pays the fee. **Cancel survey** and **Keep the survey**. The library has no destructive button variant; the boards use the primary button with the destructive wording, and a danger variant is a candidate part (section 18).
- **Outcomes** as in section 8.3; then the Cancelled state of section 6.2.
- **After the end epoch:** the button is not shown; "A survey can be cancelled only before it closes."
- **Signed in with another key:** no button. A line under the facts: "Only the owner's key can cancel this survey."

## 15. Versions and migration

- Version 5 is pinned (D19). The gateway records `spec_version` on every survey and response; 1694.io renders, answers and tallies only version 5.
- A response uses its survey's version, always. When 1694.io adds a version, it keeps writing version 5 answers to version 5 surveys.
- **Migration**, when a new version is published: (1) the gateway decodes it and keeps its own reasons; (2) the module adds an adapter per version behind `SurveyProvider`, so pages do not change; (3) the builder writes the new version only after Preview interop with one other tool; (4) older versions stay readable for good. Nothing is stored by 1694.io, so there is no data to migrate.
- The interop URNs of the CIP's method registry are shown in On-chain record, never written to metadata.

## 16. Data the build needs

### 16.1 Gateway (infrastructure)

| Need | Today | Asked for |
|---|---|---|
| List filters and figures | `action`, `owner`, `final`, `valid`; no counts | `status` (open, closed, cancelled, sealed), `role`, `q` (the on-chain title only: the gateway fetches no presentation documents, so an external-content survey with an empty title is found by owner or link, not by words), `order` (closing, newest, answers), several `owner` values in one read (for **Created by me**), and per survey the counted answers and question types |
| Tally | Responses only (`counted`, `latest`) | `surveys/{tx}/{index}/tally`: per role, per question, the figures of section 10.2, plus counts per exclusion reason, as one read at one slot |
| Sealed answers | Stored, excluded as `sealed_not_revealed`; the survey read gives only mode 0 or 1 | The Drand chain hash, round and padding on the survey read (the page and the browser encryption need them); decrypt after the round (D21), validate, count; a new reason `sealed_unreadable`; `reveal_status` per survey |
| Stake at an epoch | DRep and pool distributions per epoch exist | Per stake credential at a given epoch, batched, by D20 |
| Raw payload | Decoded fields only | The definition's CBOR hex for On-chain record |

### 16.2 1694.io

- **Read API:** list, survey, responses, tally, cancellations, presentation document (hash-checked), weighting; failures as `503` like `GatewaySurveys` today.
- **Build routes** through the fee service of #575: answer (all seven types, sealed ciphertext pass-through, rationale), create (definition, presentation upload, size check, owner as required signer), cancel. Each re-checks the role from the session, never the wallet.
- **Sign-in for surveys:** two roles for `POST /auth/governance/challenge`: `keyholder`, proven by a payment key signature (CIP-30 `signData` with a payment address), and `stakeholder`, the same stake-key proof as `delegator` with the CIP's rule (a registered stake key delegated to a pool or a DRep). Survey routes accept `stakeholder`; the Voting Center keeps `delegator`. A `stakeholder` delegated to a DRep is sponsored from its `delegator` count (D4).
- **Metadata-only offline signing** for pools and committee members (section 2).
- **`gov_action_lifetime`** comes from the existing `getEpochParameters` read.
- **Anchor check:** fetch, hash, JSON-LD terms, link fields, end epoch rule.

### 16.3 Survey `invalid_reason`, in words

Six reasons reach the page, each with a sentence: `invalid_roles` ("It names a role CIP-179 does not define"), `invalid_question` ("A question's limits cannot be met, for example more choices required than it has options"), `end_epoch_not_future` ("It closes in an epoch that had already begun when it was recorded"), `owner_not_proven` ("The transaction was not signed by the owner it names"), `malformed` ("It cannot be read as CIP-179") and `unsupported_version` (D19). The build adds a test that every reason the gateway can give has words.

## 17. Shared test vectors

[`assets/26-survey-vectors/`](assets/26-survey-vectors/) holds, for each of the seven question types, one definition, its responses and one cancellation, as JSON in the CIP's style and as CBOR hex, with the expected tally under the rules of section 10; one vector per invalid case with its single expected reason; a sealed survey with a real quicknet ciphertext and its revealed tally; and a governance link anchor with two failing variants. `check_vectors.py` re-decodes every vector and recomputes every expectation with a second implementation. The build proves 1694.io matches them, then runs them against Civitas Explorer and DRepTalk (the CIP's acceptance criterion), recording any difference as a finding for the CIP authors rather than changing the vectors silently. `vectors.md` lists eleven places where the CIP text left a choice and the choice made (for example: a response must answer at least one question; only counted responses compete for "latest"; an even median is the exact mean of the two middle values). Check results at the time of writing: 1,182 checks passed, the gateway's own decoder and decision code agree on all 67 responses, and four sealed answers decrypt against live quicknet beacons.

[Verification results and Preview operator checklist for #681](../../implementation/681-survey-verification.md).

## 18. Requirements the boards cannot show

- **Keyboard.** Ranking is fully usable with the buttons; drag is optional. Points fields move focus in option order and the remaining-points line is a live region. Every chart has a table.
- **Bytes, not characters.** Every on-chain text field counts UTF-8 bytes; the counter says "bytes". The one character counter is the rationale's (D18), which is stored off chain.
- **Plain text.** Survey titles, descriptions, prompts and labels from the chain or a presentation document are rendered as plain text, never Markdown or HTML, and URLs in them are not linked.
- **Survey text is not translated.** It is shown as written, with `lang` unset; the interface around it is translated.
- **Large surveys.** A survey with thousands of answers pages its Responses (100 per page); the tally comes from one gateway read, never from summing pages in the browser.
- **Candidate library parts** (not added): ranking list, points allocator, rating row, a danger button variant for cancelling, a disabled button, and an italic text style (the boards use the library style with an italic override for "Untitled survey", "Question 1" and "Option 1").

## 19. Risks and what is not verified

| Risk | Mitigation |
|---|---|
| CIP-179 changes again (it is Proposed) | D19 and section 15 |
| Abuse in survey text | Plain text only; no moderation in this release because the app keeps no state. A hide list for reviewers would be the first app state for surveys and is left for a later decision |
| `tlock-js` in hardware-wallet and mobile browsers | Encryption needs no wallet; verify on Preview |
| Payment key sign-in for Keyholders | New; verify with Ledger and Trezor on Preview |
| End epoch prediction for linked surveys | The builder names the epoch the action must be submitted in. Before submission Check an anchor can only report the end epoch line as **Not yet**; a late submission leaves the survey valid but unlinked, and the action page says why |
| Platform wallet cost of sponsored answers | D4 shares the Voting Center quota; Keyholders pay |

Not verified in this pass: interop with Civitas Explorer and DRepTalk; any transaction on Preview; `tlock-js` in a browser; the gateway routes of section 16.1, which do not exist yet.

## 20. Build tickets

Phase **[UI Build 17.n]**, filed on 13 December 2026 as #660 to #681 with the full Lido body, labels, effort and dependency links. Each links its spec section and boards.

| # | Kind | Ticket | Depends on |
|---|---|---|---|
| [17.1](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/660) | API (gateway) | Survey list filters and order, per-survey tally and exclusion counts | none |
| [17.2](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/661) | API (gateway) | Open sealed answers after the Drand round, validate and count | none |
| [17.3](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/662) | API (gateway) | Stake per stake credential at an epoch, batched (D20) | none |
| [17.4](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/663) | API | Surveys read API: list, survey, responses, tally, cancellations, presentation, versions | 17.1 |
| [17.5](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/664) | API | 1694.io weighting: one per credential, by stake, square root of stake, snapshot rules | 17.3, 17.4 |
| [17.6](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/665) | API | Label 17 encoder for every question and answer type, cancellations and sealed pass-through, checked against the vectors | none |
| [17.7](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/666) | Auth | Keyholder sign-in with a payment key, and the CIP-179 stakeholder rule for survey routes | none |
| [17.8](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/667) | API | Answer build route: role re-check, validation, rationale on IPFS, fees and sponsorship rule, metadata-only offline signing | 17.4, 17.6, 17.7, #575 |
| [17.9](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/668) | API | Create and cancel build routes: presentation upload, size check, owner signer, creator pays | 17.6, #575 |
| [17.10](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/669) | API | Anchor check and link kit | 17.4 |
| [17.11](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/670) | Build | Surveys list page and navigation | 17.4 |
| [17.12](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/671) | Build | Survey page: facts, states, Questions and Definition tabs, external content | 17.4 |
| [17.13](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/672) | Build | Answer form: seven question types, role choice, validation, rationale | 17.12 |
| [17.14](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/673) | Build | Review, signing and outcomes, change answer; sealed encryption and the browser copy | 17.8, 17.13 |
| [17.15](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/674) | Build | Results: per role and type, abstain, provisional and final, sealed states, weighting switch | 17.4, 17.5 |
| [17.16](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/675) | Build | Responses tab and CSV exports | 17.4 |
| [17.17](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/676) | Build | Survey builder | 17.9 |
| [17.18](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/677) | Build | Cancel a survey | 17.9, 17.12 |
| [17.19](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/678) | Build | Link kit page, Check an anchor, Surveys section on the action page | 17.10, 17.12 |
| [17.20](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/679) | Build | Budget polls as a module source (GovTool adapter), listed among surveys | 17.11 |
| [17.21](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/680) | Build | Translations and community review | 17.11–17.20 |
| [17.22](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/681) | Verify | Vectors against Civitas Explorer and DRepTalk; Preview end to end with hardware wallets: create, answer as each role, sealed reveal, cancel, link | all |

## 21. Penpot board coverage

File [`1694.io — 42 Surveys`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28) (id `803f9c8d-fdc0-81e3-8009-1768c6825fe5`), page `42 Surveys` (id `7e98148d-9e0c-5b2e-817a-7b5a809b4b28`), revision 117: 486 boards, 78,491 objects. Each row links to the 1280 px light board. Every family has 375, 768, 1280 and 1536 px boards in both themes. **Yes** in the Languages column means the family also has German, Japanese, Swahili, Vietnamese and Chinese at 375 and 1280 px in light, machine translated to check the layout only; survey text stays as written (section 18). The file is linked to the shared library; no other file and not the library was written.

For live read-back, save the Penpot `get-page` JSON for this page and run `python3 docs/specs/ui-ux/checks/survey_boards.py <page.json[.gz]>`. It reads this table as the inventory contract and checks names, widths, themes, languages, the board each link names, one design note per board, selected copy per family and prototype destinations. It does not check rendered text or working navigation.

| Family (1280 px light) | Spec | Languages |
|---|---|---|
| [Surveys: list](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=7ae5b294-0b96-54cf-80d1-2c248ddb9176) | 6.1 | Yes |
| [Surveys: no match](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=689a69f1-6b97-5ae5-941a-af116c5be266) | 6.1 | No |
| [Surveys: loading](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=c864cf33-f2eb-5c91-b215-0fdd32ea3f2f) | 6.1 | No |
| [Surveys: could not load](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=37258c8e-be6c-5732-a68d-fb593eec0a62) | 6.1 | No |
| [Survey: open, visitor](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=45f7f415-4728-55a2-8514-1b41f5afd475) | 6.2 | Yes |
| [Survey: open, signed in and eligible](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=7c7eb8d4-253e-5dee-9b7c-39e2d2c5d255) | 6.2 | No |
| [Survey: sealed, open](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=6561cdb2-e75d-51a1-a607-d0788a21a3a2) | 6.2, 9 | No |
| [Survey: text could not be loaded](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=e2562c0e-b7ec-5599-9c92-521a27cef306) | 6.2 | No |
| [Survey: text does not match](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=cdeb6916-d02b-5139-9d2d-ff8407afd4bb) | 6.2 | No |
| [Survey: closed, final](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=29f0267e-ee52-5bf0-b3e1-e4274a9bc758) | 6.2, 10 | No |
| [Survey: cancelled](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=54db0bdf-d520-559d-9e52-0a5cbba7fdc7) | 6.2, 14 | No |
| [Survey: unsupported version](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=b06bbede-75b1-5f35-9e1e-9d9632fe0c6a) | 6.2, 15 | No |
| [Survey: not valid](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=633f70d7-872a-514f-9d1b-5fbc7ce722ea) | 6.2, 16.3 | No |
| [Survey: Definition tab](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=251a6198-2525-53c8-b62c-f7b59cadc5b2) | 6.2, 15 | No |
| [Answer: choose a role](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=9a133346-8200-530b-8cca-5754e0eddfd0) | 8.1 | No |
| [Answer: not eligible](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=1e60cee8-dc32-5db9-a899-a9b28ccb99fa) | 8.1 | No |
| [Answer: choice questions](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=97bd7009-3262-5c3a-9791-ceda5d154485) | 7 | Yes |
| [Answer: number questions](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=42aef3a6-bd52-5f77-a11c-a06bf6ab110b) | 7 | Yes |
| [Answer: errors](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=4a197b0c-5b95-51d7-8ca4-61ead9434bef) | 7, 8.4 | No |
| [Answer: a question 1694.io cannot answer](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=b70b2dec-7dee-5942-9451-3ce460414f83) | D14, 7 | No |
| [Answer: rationale](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=92a6f837-db25-5e24-8642-e1454d42b2a2) | D18, 8.2 | No |
| [Answer: review, public](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=e5df38db-2d9f-57cc-b6ae-6a46f2c156c6) | 8.2 | Yes |
| [Answer: review, sealed](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=3792aec3-100a-5d53-b571-a7037b49f7a7) | 8.2, 9 | No |
| [Answer: signing as a stake pool](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=10be2fa3-d391-5ed4-a405-1165b9900140) | 8.1, spec 25 7.4 | No |
| [Answer: confirmed](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=d7bbd8a5-08c9-5cd7-8d56-8d36cda35f06) | 8.3 | No |
| [Answer: survey closed while reviewing](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=23be0753-23cc-5780-ac8b-b05dcea34b89) | 8.4 | No |
| [Answer: counted, change answer](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=a4da0657-9a17-57f5-9030-4591dbc40a5a) | 8.3, D17 | No |
| [Answer: recorded but not counted](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=89274074-72b7-544c-9530-8a6ecefca66e) | 8.3, 8.4 | No |
| [Answer: sealed answer sent](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=4e153ce6-eddc-5a69-acf8-83b24cdee10b) | 9, D10 | No |
| [Results: choice questions](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=3324fcfb-0150-548e-bdc4-e42eeb794875) | 10, 7 | Yes |
| [Results: ranking](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=d2173f09-7239-5d23-ba8d-e50ebe9d8756) | 10, 7 | No |
| [Results: numbers](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=25e44414-a8cd-51d0-8a0c-c2ac013f1676) | 10, 7 | No |
| [Results: by stake](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=bfb5f081-9f9d-5b60-968a-2d097f1181af) | 10.4 | No |
| [Results: sealed, waiting to open](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=d2315cec-85de-595d-b48f-8403f7db9ad8) | 9, 10.3 | No |
| [Results: final, roles re-checked](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=79c944af-4d8b-5692-a841-91f612f39779) | 8.4, 10.1 | No |
| [Results: no answers yet](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=0c1d93eb-2cc4-5faf-9245-6bbad395a449) | 10.3 | No |
| [Responses: list](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=602bec34-5473-531a-8006-d8f8a5b4eafa) | 11 | No |
| [Responses: download CSV](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=5d0f793b-8d9d-529d-bcac-ed5b8de78f71) | 10.5 | No |
| [Cancel: confirm](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=4d787cf7-5b17-5853-9bcd-848d20ecc914) | 14 | No |
| [Cancel: cancelled](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=77a1ee89-dc0c-54f2-8e74-7871a93e5461) | 14 | No |
| [Create: about](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=421e12ec-561a-5c1b-88fe-2d18100b3833) | 12 | Yes |
| [Create: who may answer](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=ff05b797-425e-5ffe-aea8-655fac19eb5d) | 12 | No |
| [Create: questions](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=118a07b3-be27-5918-a232-616ee0ac6edd) | 12 | No |
| [Create: label too long, external text](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=48f5af0d-ff34-5c22-82b9-4d6c91c052b6) | 12, D13 | No |
| [Create: closing and answers](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=8ec7fc71-b140-52ec-a9b0-153dd5c9c039) | 12, D9 | No |
| [Create: link to an action](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=2ca0c0b1-83dc-5904-bbb1-c44a1da2f210) | 13.2 | No |
| [Create: review](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=59d7d22b-94bb-5347-8453-208748e114f4) | 12 | No |
| [Create: too large](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=340ab1d4-3f6b-58f8-b0df-9b3684ef5808) | 12 | No |
| [Create: published, link kit](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=9c1b5013-b7eb-5397-b599-0646a7443786) | 12, 13.2 | No |
| [Check an anchor](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=e8a562fa-a50e-5367-8531-a7b5257847a2) | 13.3 | No |
| [Action: Surveys section](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=6754785d-0329-5124-bd1c-7068b69171c3) | 4, 13.4 | No |
| [Surveys: a GovTool budget poll](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28&board-id=dd1b6cec-dc89-5acb-9023-210a800da784) | 5, D16 | No |

**What the checks found at revision 117.** All 52 families have all eight boards and the seven language families are complete; component instances 5,025, all from the shared library and hidden in the viewer; 119,958 colour uses, the only ones not bound to the library being the 4,084 logo paths, as on the main file; 376 of 41,182 text runs without a library text style (304 Japanese and Chinese runs, for which the library has no style, and 72 in the copied action board); every board has exactly one design note; 364 byte counters all say bytes (the rationale's character counter is off chain, D18); 1,696 bars, all with their number in text. The lido-design geometry audit passed 179,194 checks. All 486 boards were rendered natively at their latest revision: 40,750 text blocks measured, none outside its box. The render review was done by a vision model over the 1280 px light and 375 px dark board of every family, in three rounds; its findings were fixed and the changed boards rendered again. The boards' layer order differs from the build order after the last two passes; positions are correct.

**Open findings, minor.** At 375 px a not-ranked option's **Add** sits on its own line and the caption mentions dragging though no handle is drawn; the **Other ways to sign** buttons are content width; a green "Survey cancelled" banner sits under the red **Cancelled** badge; monospace values sit 2 to 3 px above their labels. Shared parts not changed here: the footer wordmark wraps at 375 px and a phone dialog overlaps the header.

**Not drawn.** Described in this spec but without a board: **Answer in the Voting Center** on a Voting Center survey (D15); Keyholder sign-in (16.2); results loading, **Opening the sealed answers**, Drand unavailable, closed but not yet final, and gateway unavailable on the survey page (6.2, 9, 10.3); a required custom question (described in the note of family 20). The prototype flows were written but not exercised.

**Sample data.** Ten invented surveys carry the families: five from the brief and five added where a board needed question types or states the first five do not have. Drand rounds are computed from quicknet's genesis (round 35,143,909 at the end of epoch 614).

## 22. Acceptance criteria for the build

1. Every survey the gateway lists as valid version 5 renders with every question type, in both themes and at 375, 768, 1280 and 1536 px.
2. 1694.io's tallies equal the expected tallies of every vector in section 17, and Civitas Explorer's and DRepTalk's for the same vectors, or each difference is reported.
3. Every gateway exclusion reason and every `invalid_reason` has words, tested.
4. A Preview survey created on 1694.io is answered as each of the five roles, changed once, cancelled in a copy, sealed in another and opened after its round, and linked by a Preview action whose expiry matches; all states match the boards.
5. Weighted views never appear without the "1694.io weighting" banner and its epoch.
6. Nothing in this module stores survey state in the 1694.io database, except the GovTool budget poll registry that already exists.
