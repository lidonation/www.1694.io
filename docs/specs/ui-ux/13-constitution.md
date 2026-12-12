# 13. Constitution

| | |
| --- | --- |
| Ticket | [#274](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/274) |
| Status | **Approved by Darlington on 5 December 2026** ("approved."), with the fourteen choices of section 2 as drawn. The page, the version history and the comparison are drawn in the Penpot file `1694.io — 31 Constitution (optimized)`, 128 boards, and the prototype board in `1694.io 2.0` is replaced (section 13). The history was read from the chain and checked by Q; a person who follows governance checks it on the build ([UI Build 3.30](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/610)). The translations are drafts. **Amended by [#611](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/611) on 6 December 2026: section 7.1, a version in force the ledger cannot confirm. Proposed by Q; not yet approved** |
| Route | `/learn/cardano-governance-constitution` |
| Code baseline | `release/2.0.0` at `787b96ca68ffb78956cd024fddfc068db384feaa`; section 7.1 (#611) at `5ed6e8d9d9d096224ffca043b55636a21450f408`, with `GET /constitution` as merged from [!916](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/916) |
| Builds on | [spec 03, section 6.2 (the CIP-1694 reading page)](03-design-system-and-shell.md#62-cip-1694-learncip-1694) and [section 6.3 (pages to build later)](03-design-system-and-shell.md#63-pages-to-build-later); [spec 14, section 6 (links to a governance action)](14-governance-actions.md#6-links-handoffs-and-the-governance-action-view-preference) |
| Build | [UI Build 3.22](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/602) to [UI Build 3.30](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/610), in To Do after MBOs & Groups and before the Voting Center: the versions API ([UI Build 3.22](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/602)), the texts ([UI Build 3.23](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/603)), the comparison API ([UI Build 3.24](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/604)), the reading page ([UI Build 3.25](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/605)), Version history and Guardrails ([UI Build 3.26](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/606)), the comparison page ([UI Build 3.27](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/607)), the Penpot library parts ([UI Build 3.28](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/608)), translations ([UI Build 3.29](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/609)) and verification ([UI Build 3.30](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/610)) |

The constitution page answers three questions for a reader who has just read CIP-1694: what the constitution in force says, how it came to be the one in force, and what guards it. It is a reading page like CIP-1694, with a history of every version that reached the chain and a comparison of any two of them.

## 1. What is already decided

| Date | Decision | By | Where |
| --- | --- | --- | --- |
| 17 November 2026 | Constitution is in the Learn menu; the CIP-1694 page's Constitution group links to it with Read the constitution | Darlington | #274, spec 03 section 6.2 |
| 21 November 2026 | The route is `/learn/cardano-governance-constitution`: "Yes, /learn/cardano-governance-constitution." | Darlington | spec 03 section 6.3 |
| 21 November 2026 | Comparing versions is in scope: "Lets include it, create a design ticket if it doesn't exist" | Darlington | #274 |
| 21 November 2026 | One older version and a comparison are the same page with the version, or the two versions, in the query; the URL alone decides and nothing is stored | Q, under Darlington's delegation | #274, spec 03 section 11.0a row 4 |
| 19 November 2026 | Every page is drawn at 1536 px; the 1280 layout is not stretched and running text is no wider than at 1280 | Darlington | spec 03 section 2.4; here section 8.1 |
| 17 November 2026 | The constitution text is shown in its original language in every locale, like the CIP; only the page chrome is translated | Darlington | #274 |
| 5 December 2026 | The design is approved, with the fourteen choices of section 2: "approved." | Darlington | #274 |

The marking rules for changed text in #274 are requirements, not choices. Section 6.2 says how each is met.

## 2. Choices made in this design, approved by Darlington on 5 December 2026

Each is drawn and works in the [prototype](assets/constitution-prototype.html). None reopens a decision of section 1. Darlington approved them as drawn on 5 December 2026.

| # | Point | Choice | Why |
| --- | --- | --- | --- |
| 1 | Order of the page | Head with the version card, then the text, then Version history, then Guardrails | A reader who follows Read the constitution came for the text. History and Guardrails are one screen each; the contents rail (box below 1024 px) and the version card's links reach them without scrolling the text |
| 2 | Names of the versions | "Cardano Constitution 2 (v2.4)", "Constitution v2.3", "Constitution v2.0", "Cardano Constitution 1 (v1.0)", "Interim Constitution" | The repository calls the ratified ones Cardano Constitution 1 and 2; the governance actions call them v2.0, v2.3 and v2.4; the documents carry no number. Both names together match both sources |
| 3 | What a version links to | Its governance action on 1694.io, `/cardano-governance-actions/<governance action id>`, by the rule of spec 14 section 6 (it follows the Governance action view preference). The Interim Constitution reads "No governance action" | #274: "That link goes to the site's own governance action page" |
| 4 | Where the text comes from | The anchor recorded on chain, fetched through our IPFS gateway (`ipfs.2lovelaces.com/cid/…`) and checked against the anchor hash. "Open the original ↗" goes to that address. GitHub is named as a second source only where the repository holds the file | The chain is the record; two of the five versions are not in the repository at all (section 12) |
| 5 | Addresses | `?version=1.0` (values `2.4`, `2.3`, `2.0`, `1.0`, `interim`) for one version; `?from=1.0&to=2.4` for a comparison. No query is the version in force. A changed section has a fragment (`#…`). Parameter names stay for the build to settle, as decided | The URL alone decides; Back restores the pair |
| 6 | The unit of comparison | The section, the smallest numbered part of the text (Preamble, Defined terms and appendix parts count as one each). The summary gives four figures: sections changed, added, removed, moved or renumbered | Article-level counts hide almost everything: from 1.0 to 2.4 eight articles became four |
| 7 | Moved | A section whose text is found again under another number or article is "Moved" and says "Was Section 2, Article V."; if its text also changed it carries both Changed and Moved. A removed section whose wording largely survives inside another one says "Much of its wording is now in Section 4, Article II." | #274: a moved article is shown as moved, not as a removal and an addition. Many 1.0 sections were merged, which is neither |
| 8 | Show only what changed | On by default. It folds runs of unchanged sections ("4 unchanged sections · Show") and runs of two or more unchanged paragraphs inside a changed section. Off shows the whole text with the changes marked | A comparison opened for its changes should start with them; folded text always says how much is hidden |
| 9 | A long change | An added or removed passage of more than 90 words shows its first 60 and "Show the rest of this change (219 words)" | A wholly new section otherwise fills several screens at 375 px |
| 10 | Moving between changes | Previous change and Next change buttons with "Change 3 of 225" in a bar that stays in view; focus moves to the change, which is announced with its section. No single-key shortcuts | Single-key shortcuts need a way to turn them off (WCAG 2.1.4); buttons need nothing |
| 11 | One column or side by side | One column by default at every width; from 1024 px "Side by side" is a second option in the bar. The choice is in the URL (`view=side`), not stored | Side by side halves the measure; it helps on short sections, not on a reorganised text |
| 12 | Choosing versions | Two pickers, From and To, each a button that opens a list of the five versions with their status and epochs; Swap between them. On the comparison page a choice applies at once; in Version history the box has a Compare button | The status beside each name is the point of the list; a native select cannot show it |
| 13 | The default comparison | The version in force against the one it replaced (1.0 → 2.4). Compare with the version before (in the version card) and Compare with the version in force (on each older version) open it | #274 |
| 14 | What the guardrails section says about the script | The script checks proposed protocol parameter changes against the limits of Appendix I, and a parameter it does not know fails; treasury withdrawals pass it without checks, so their guardrails, and those of every other type, are judged by voters and the Constitutional Committee | From the script's documentation (section 12.3), not from reading the deployed script; to be checked with the history |

## 3. The reading page

In order, which is also the keyboard order:

1. **Shell** from [#237](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/237), Learn current in the navigation.
2. **Breadcrumb**: Home / Learn / Constitution. Learn is plain text, as on the other Learn pages (spec 03 section 6).
3. **Contents rail** from 1024 px, "On this page": The constitution, then each part of the text (Preamble, Defined terms, Article I to IV, Appendix I and II, as the document titles them), then Version history and Guardrails. The current item is marked as in spec 03 section 6. Below 1024 px it is the contents control after the version card.
4. **Head**: `h1` "Cardano Constitution" in `title-xl`; the lead in `body-large`; two badges, "Source: on chain" (information) and "In force since epoch 609" (success).
5. **The version card** (`h2` "Version in force", in the label style). Rows: Version (name and status badge), In force (epoch and date), Governance action (the shortened ID, a link, section 2 item 3), Document hash (in full, `mono-small`, with Copy), Guardrails script (the shortened hash, a link to Guardrails), Text ("Fetched from ipfs.2lovelaces.com. Its hash matches the one on chain." and Open the original ↗). Then Compare with the version before. At 1536 px the card moves beside the reading column (section 8.1).
6. **The constitution** (`h2`), one sentence naming the version and the original language, then the document: a part of the text is an `h3` (`title-md`), a section an `h4` (`prose-h4`), deeper headings `h5` and `h6`. Paragraphs in `body`; numbered and lettered lists keep the document's markers; the whole document carries `lang="en"`.
7. **Version history** (section 4).
8. **Guardrails** (section 5).
9. **Footer.**

**One older version** (`?version=1.0`) is the same page. A notice opens the body, before the version card: for a replaced version "You are reading a replaced version" (information); for a version that was not ratified "This version was not ratified" (warning); for the Interim Constitution "You are reading the Interim Constitution". Each says the epochs and offers Read the version in force and Compare with the version in force. The card is titled "This version"; the head keeps "In force since epoch 609", which is about the constitution, not the version shown.

The boards draw the text as the CIP-1694 boards do: every part and section heading with its opening paragraph. The prototype has the five texts in full.

## 4. Version history

1. `h2` "Version history" and one sentence: every version that reached the chain, newest first; versions that were not ratified are listed because they explain the ones that were.
2. **Compare two versions**: From and To (section 2 item 12), Swap, and Compare.
3. **The list**, one item for each version, newest first: the name (`h3`), the status badge (In force, success; Replaced, neutral; Not ratified, danger; Interim, replaced, neutral); one line of epochs ("In force since epoch 609, 24 January 2026.", "In force from epoch 542 to epoch 608.", "Proposed in epoch 586. Expired in epoch 593 without being ratified.", and for the Interim Constitution the epochs and that it had no governance action); the document hash, shortened, in `mono-small`; then the links Read this version, Governance action and Compare with the version in force. The version being read is tinted and reads "You are reading this version" instead of the first link.
4. A version whose text cannot be fetched keeps its row and gains the warning badge "Text unavailable".

Every link that repeats down the list names its version for a screen reader ("Read this version: Constitution v2.3").

## 5. Guardrails

1. `h2` "Guardrails" and what they are, in two sentences, with where they are in the text (Appendix I).
2. **The guardrails script** card: what it does in one paragraph, the script hash in full with Copy, and "The same script since epoch 507. Every version of the constitution has kept it."
3. Two cards side by side from 768 px: **Checked by the script** and **Left to voters and the Constitutional Committee** (section 2 item 14). Each has an icon and a heading, so neither is told apart by colour.
4. Read Appendix I (a link into the text) and Script on GitHub ↗.

## 6. The comparison

### 6.1 The page

1. **Shell**, Learn current.
2. **Breadcrumb**: Home / Learn / Constitution / Compare versions.
3. **Rail** from 1024 px, "Changed sections (53)": each section that is not unchanged, with its badges. A removed section is named where it was, "Section 2, Article II in v1.0". Below 1024 px the same list is a disclosure in the summary card.
4. `h1` "Compare versions of the constitution" and one sentence.
5. **Choose versions**: From, Swap, To. A choice applies at once and changes the address.
6. **Summary** (`h2` the pair, "Cardano Constitution 1 (v1.0) → Cardano Constitution 2 (v2.4)"): "Sections" and four figures in the style of the Pulse epoch figures (changed, added, removed, moved or renumbered), the caption of section 2 item 6. At 1536 px the summary moves beside the column.
7. **The bar**, which stays in view: Previous change, "Change 3 of 225", Next change; Show only what changed (a switch); from 1024 px In one column / Side by side. Below 768 px the switch sits above the bar so that the bar is one row.
8. **The sections**, in the order of the newer version, each with a removed section placed where it stood: the part of the text in small type, the section heading (`h3`), its badges (Added, success; Removed, danger; Changed, warning; Moved, information) and, for a moved section, where it was.

### 6.2 Marking changed text (the requirements of #274)

| Requirement | How it is met |
| --- | --- |
| Insertions and deletions are marked up as such and each carries a word read by a screen reader | `<ins>` and `<del>`, each starting with visually hidden "Added:" or "Removed:" |
| Colour is never the only sign; contrast holds in light and dark | Added text is underlined (2 px), removed text struck through (2 px), on a tint. Text on the tints: 16.0:1 and 15.7:1 in light, 13.7:1 and 14.4:1 in dark. The underline and the strike against their tints: 5.8:1 and 5.7:1 in light, 9.3:1 and 7.1:1 in dark, above the 3:1 for non-text marks. In greyscale the underline and the strike still tell them apart |
| Next and previous change with the keyboard; a list of changed sections links to each | Section 6.1 items 3 and 7; section 2 item 10 |
| A moved or renumbered section is shown as moved | Section 2 item 7 |
| Unchanged text can be folded, and a folded stretch says how much is hidden | Section 2 item 8: "2 unchanged paragraphs", "4 unchanged sections" |
| Compared in the original language in every locale; only the chrome is translated | Every section of the comparison carries `lang="en"` |
| Nothing animates on changing versions under reduced motion | A change of versions re-renders in place. Moving to a change scrolls smoothly and outlines the change briefly only without `prefers-reduced-motion: reduce` |

Inside a changed section the text is compared paragraph by paragraph and then word by word; a short unchanged word between two changes is taken into the change, so a rewritten phrase reads as one removal and one addition. Side by side, removed text is in the left column and added text in the right; a paragraph that exists on one side only leaves a sunken gap on the other.

### 6.3 States

| State | What the page shows |
| --- | --- |
| Choosing versions | The From list open over the summary: the five versions, the chosen one ticked, the focused one outlined |
| The same version twice | "You chose the same version twice" and "Choose a different version in From or To to see what changed." No summary |
| No differences | The summary without figures and "These two versions have the same text", with both hashes, which differ because the files differ in layout |
| A version whose text cannot be fetched | The comparison is refused: "We cannot compare these versions", why, Try again and Open the original ↗ |
| A long change opened | The rest of the change, and Show less |
| Removed and moved sections | As in section 6.1 item 8 |
| All text shown | Show only what changed off |
| At a change | The current change outlined, the count in the bar, the rail's current section marked |

## 7. States of the reading page

| State | What the page shows | Board |
| --- | --- | --- |
| Default | The version in force | `Constitution — …` |
| An older version | Notice, card "This version", the text of that version | `… — an older version`, `… — the Interim Constitution` |
| A version not ratified | Warning notice | `… — a version not ratified` |
| Loading | Title, lead and badges stay; the card and the text are placeholders; "Loading the constitution…"; the rail's items are placeholders | `… — loading` |
| Source unavailable | Under The constitution: "We could not load the text of the constitution", that the address did not respond, and that history and guardrails come from the chain; Try again and Open the original ↗. The card's Text row says it was not fetched. History and Guardrails are shown | `… — source unavailable` |
| A version whose text cannot be fetched | The same for that version, and its history row has "Text unavailable" | `… — a version whose text cannot be fetched` |
| Hash does not match | A danger notice above the text, worded as on the governance action page (spec 14 section 5.8): "The text does not match its hash"; the text is still shown; the card's Text row says it does not match | `… — hash does not match` |
| Version history in view | The history and the compare box | `… — version history` |
| The ledger cannot be reached (#611) | Section 7.1: no version card and no text; "Current version couldn't be verified." above Version history; nothing in force | `… — current version not verified` |
| The ledger's constitution is not in the history (#611) | Section 7.1, with its own explanation | `… — ledger version not in history` |
| A chosen version while the version in force is not confirmed (#611) | That version, its notice and its text state; nothing that needs the version in force; the notice above Version history | `… — an older version, current not verified`, `… — an older version, current not verified, version history` |
| Try again: checking, checked again, confirmed (#611) | Section 7.1 items 6 to 8 | `… — current version not verified, checking`, `… — current version not verified, checked again`, `… — current version confirmed after retry` |

The loading and source-unavailable states follow the CIP-1694 page's (spec 03 section 6.2): the title stays, the body is placeholders or one alert with Try again and the original.

### 7.1 When the ledger cannot confirm the version in force ([#611](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/611))

**Proposed by Q on 6 December 2026; not yet approved.** `GET /constitution` ([#602](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/602)) says whether the ledger confirmed a version: `ledgerStatus` is `matched` with `inForceVersionId`, or `unavailable` (the ledger did not answer) or `unmatched` (the ledger answered with a constitution whose document anchor and guardrails script together match no indexed version), both with `inForceVersionId` null. The states of section 7 above describe the text of the version shown; this one describes whether any version can be called in force. A failed history request is not this state: it is the source-unavailable treatment for the whole page.

1. **No version chosen** (no `?version=`). No version card, no text and no Guardrails: each would describe a version the page cannot name. The head keeps its title, lead and "Source: on chain"; "In force since epoch …" goes. A warning notice follows the head, above Version history:
   - `unavailable`: **"Current version couldn't be verified."** "We couldn't reach the Cardano ledger to confirm which version is in force. The version history below comes from the governance actions we index, so no version in it is marked as in force until the ledger confirms one."
   - `unmatched`: **"The ledger's current constitution isn't in version history yet."** "The ledger answered, but the constitution it holds doesn't match any version we have indexed. It may have been enacted moments ago. Until it is indexed, no version below is marked as in force."
   - Then **Try again**. The contents rail has Version history only.
2. **The history** is the response's, in its order. No row is "In force" and no row is selected or tinted. A row the response would otherwise call current, or an enacted version not known to be replaced (`unknown`), reads **"Status not confirmed"** (neutral badge) and "Entered force in epoch 609, 24 January 2026." Replaced, Not ratified and Interim keep their badges: they come from the history, not from the ledger. Every row has **Read this version** (`?version=<id>`, including the newest) and Governance action; none has Compare with the version in force.
3. **Compare two versions** stays. With nothing chosen, From and To read "Choose a version" and "Any version in the history". Compare with either unchosen says "Choose a version in From and in To." and moves focus to the first unchosen picker. A comparison of two chosen versions (`?from=&to=`) works as in section 6; the pickers show "Status not confirmed" where they would show In force.
4. **A version chosen** (`?version=` valid). That version stays, with its own notice (replaced, not ratified, Interim), its card titled "This version" and its own text state (loaded, cannot be fetched, hash does not match). What needs a confirmed version in force goes: Read the version in force, Compare with the version in force, Compare with the version before, and "In force since epoch …". The newest enacted version, chosen, has no notice of its own; its card's Version row reads "Status not confirmed" and its second row is "Entered force". The notice of item 1 sits above Version history, after the text.
5. **Nothing is guessed.** The page never selects the newest row, never calls a row in force from its own status, and never uses another network's answer: a Preview site that gets a mainnet answer treats it as a failed request.
6. **Try again** asks `GET /constitution` again, on the same site and network, without leaving the page or changing the address. While it checks, the button reads "Checking…" (`aria-disabled`, still focused) and the history stays as it is. In the build it is UI SDK's `Button` (`@ui-sdk/react/button`) with its pending state, which keeps it focusable with `aria-disabled` and announces "Checking the ledger again…" through `pendingAnnouncement` (section 9); the result line of item 7 is a polite live region, not a second alert role.
7. **Still unconfirmed, or the request failed.** The notice gains a written line, which the polite live region also announces; focus stays on Try again: "Checked again at 11:20. The ledger still couldn't be reached." / "… The ledger's constitution still isn't in version history." If the answer is now the other unresolved status, the notice changes to that explanation. A failed request: "We couldn't check again because version history didn't load. The list below has not changed."
8. **Confirmed.** The page becomes the matched page in place. With no version chosen, it shows the version `inForceVersionId` names, which need not be the first row; a chosen version stays chosen and regains the actions of item 4. Where the warning was, a success notice "Current version confirmed" says "The ledger confirms that Cardano Constitution 2 (v2.4) is in force." with Read it (no version chosen; a link to the text) or Read the version in force (another version chosen). Focus moves to that notice, because the button that had it is gone; the live region announces the sentence.

Status is written, never colour alone: each notice has an icon and a heading, each badge a word. The notices reuse the alert of section 7 (warning, success); the success alert adds a check-in-octagon icon in the style of the other alert icons. The strings are in the translation files under `constitution.ledger`; the five translations are drafts (section 10).

## 8. Widths

| Width | Layout |
| --- | --- |
| 375 | One column. The contents control after the version card. Pickers stacked with Swap between. Summary figures two by two. The switch above the change bar |
| 768 | One column at most 720 px. The version card's rows as label and value. Pickers side by side with Swap between. Four figures in a row. Guardrail cards side by side |
| 1024 and 1280 | Contents rail 256 px at the margin, reading column 720 px beside it (as CIP-1694). On the comparison the rail is the list of changed sections. Side by side becomes available |
| 1536 | Section 8.1 |

Long hashes, IDs and unbroken strings in the text wrap inside their column; nothing scrolls sideways at 320 px (checked, section 13.2).

### 8.1 At 1536 px

Boards `Constitution — 1536 — light` and `— dark`, `Constitution: compare — 1536 — light` and `— dark`, `Constitution: compare — 1536 — light — side by side`.

**What the width is for: a side column**, as on CIP-1694 at this width. The reading column keeps its 720 px measure and is centred; the contents rail stays at the margin. On the reading page the version card moves beside the column (296 px) and stays in view while the text scrolls. On the comparison the summary card does, so the figures and the pair stay in view beside the changes. Nothing else widens. Side by side uses the centre column.

## 9. Accessibility

- One `h1`; `h2` for the page's sections; the document's own headings below them (section 3 item 6). The comparison's sections are `h3` in a `section` labelled by its heading.
- The contents rail and the list of changed sections are `nav` landmarks with names. The current item has `aria-current`.
- The version pickers are buttons with `aria-haspopup="listbox"` and `aria-expanded`; the list is a `listbox` with `aria-activedescendant`, arrow keys, Home, End, Enter, Space and Escape; focus returns to the button.
- Show only what changed is a `switch`; In one column / Side by side are toggle buttons with `aria-pressed`. Fold controls say what they hide and are `aria-expanded`.
- The change count is in a polite live region; moving to a change also announces its section.
- Copy buttons are named for what they copy ("Copy the document hash") and announce "Copied".
- Pointer targets are at least 44 px high where they sit in text (links in the history, Copy, fold controls, Show the rest).
- In the build the pickers, the switch, the toggle buttons and the fold controls come from UI SDK (`@ui-sdk/react`), as `AGENTS.md` requires for keyboard, focus, popups and their ARIA; the prototype's own versions only show the behaviour.
- The automated scan of the prototype finds no violations (section 13.2). It is not a screen-reader test.

## 10. Languages

The chrome is in the six languages from the translation files (`frontend/messages/<locale>.json`); the constitution's text, the versions' names and the document's headings are in English in every locale and marked `lang="en"`. The draft strings for German, Swahili, Vietnamese, Japanese and Simplified Chinese are in the files under `constitution.reader` (#609); a person who speaks each language must review them before they are released, using the [review checklist](../609-constitution-localization.md). The strings of section 7.1 (#611) are already in the files as drafts under `constitution.ledger`, because the catalog check requires every locale to carry every key; they need the same review ([UI Build 3.29](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/609)).

## 11. Data: what exists and what is owed

| Need | Exists today | Owed |
| --- | --- | --- |
| The versions that reached the chain | Governance actions of type `new_constitution` are indexed ([`proposal.entity.ts`](../../../backend/src/entities/governance/proposal.entity.ts)) with their status | Their constitution anchor (URL and hash) and guardrails script hash, which are in the action's description on chain (Koios `proposal_list`, `proposal_description.contents[1]`); the Interim Constitution from the Conway genesis file; the epoch each became in force and stopped |
| The constitution in force now | Nothing | The ledger's current constitution (anchor and script hash), for example through Ogmios `queryLedgerState/constitution` |
| The text of each version | Nothing serves it | Fetch each anchor once through our IPFS gateway, check its blake2b-256 against the anchor hash, keep the bytes and the result. A document never changes once its hash is on chain, so it is fetched once per version, not per visit |
| The parts and sections of a text | Nothing | Parse the markdown into parts, sections and paragraphs; the five texts use two heading styles (section 12.4) |
| A comparison | Nothing | The alignment of sections and the paragraph and word changes, computed once per pair and cached; the prototype's method is in section 6.2 and in `assets/constitution-prototype.html` |
| The thresholds for a new constitution | [`getEpochParams.ts`](../../../backend/src/queries/getEpochParams.ts) returns them | Not shown on this page |

The page renders its head, history and text on the server so that search sees the text.

## 12. The history, checked

Read by Q on 5 December 2026 between 06:40 and 06:50 UTC, mainnet epoch 671, from Koios (`proposal_list` filtered to `NewConstitution`, `epoch_info`, and Ogmios `queryLedgerState/constitution` through Koios), the anchors through public IPFS gateways, and `IntersectMBO/cardano-constitution` at `3d4c0d9cc76ee4a4b02cc9742bd4d92bc408ffe2`. **Not yet checked by a person who follows governance;** that check is part of [UI Build 3.30](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/610). Record who checks it here.

### 12.1 The five versions

| Version | Status | Governance action | Proposed | In force or expired | Document hash (anchor) | Guardrails script |
| --- | --- | --- | --- | --- | --- | --- |
| Cardano Constitution 2 (v2.4) | In force | `gov_action1jxne7hynfd7frcczwumd2eggps4kvy0msjztz9t0mutpy870ksgqqp6vp3p` (`91a79f5c…b410#0`) | Epoch 601, 18 December 2025 | Ratified in epoch 608, its last possible epoch; in force from epoch 609, 24 January 2026 | `b368bdad83c727bbfe86425575233fb914eb76d05d89497f7790cf007fd95f52` | `fa24fb30…cf7d4a64` |
| Constitution v2.3 | Not ratified | `gov_action1ezp0r9rgf4njx93p9uq7l3kjs9m739jm0ntf26vplcmucec4jc0qqxjlfrc` (`c882f194…961e#0`) | Epoch 586, 3 October 2025 | Expired in epoch 593, dropped in 594 | `9fc568bb8ae398ff2e9b1cf7ca459c3648f865338a70248dd753aea175b0d4d4` | same |
| Constitution v2.0 | Not ratified | `gov_action1ypajyms3pcfmkx93r87dxy6jpc8u6pst90ylhxj7t0rwjj43puasq0x9jrw` (`207b226e…0f3b#0`) | Epoch 574, 4 August 2025 | Expired in epoch 581, dropped in 582 | `170379f4c41a1833743837770e5bdb034c089a8edc835174e73a9c5b692676cc` | same |
| Cardano Constitution 1 (v1.0) | Replaced | `gov_action133jnaewfsq8x6v08ndd87l2yqryp63r30t2dkceacxx5cply5n7sqzlcyqf` (`8c653ee5…a4fd#0`) | Epoch 537, 30 January 2025 | Ratified in epoch 541; in force from epoch 542, 23 February 2025, to epoch 608 | `2a61e2f4b63442978140c77a70daab3961b22b12b63b13949a390c097214d1c5` | same |
| Interim Constitution | Interim, replaced | None: set in the Conway genesis file | — | In force from epoch 507, 1 September 2024, to epoch 541 | `ca41a91f399259bcefe57f9858e91f6d00e1a38d6d9c63d4052914ea7bd70cb2` | same |

The guardrails script is `fa24fb305126805cf2164c161d852a0e7330cf988f1fe558cf7d4a64` (Plutus V3) in all five and in the ledger now: it has never changed. Each action's deposit was ₳ 100,000. The text fetched from each anchor hashes to the anchor hash on chain, for all five.

The versions and dates already on the CIP-1694 page's Constitution group (spec 03 section 6.2) agree with this table.

### 12.2 Where the repository and the chain disagree

The chain is used in each case.

1. The repository gives the Interim Constitution's hash for Cardano Constitution 1. The chain has `2a61e2f4…d1c5`, and the repository's own text file for it hashes to that.
2. The repository says Cardano Constitution 2 was submitted in Cardano Constitution 1's transaction (`8c653ee5…`); it was `91a79f5c…`. Its ratified and enacted epochs are still "XXX" there.
3. The repository's front page links a text file and a guardrails file for version 2 that do not exist.
4. The repository's Interim text lacks the final line break, so its hash does not match; the anchor's bytes do.
5. Constitution v2.0 and v2.3 are not in the repository. v2.0's proposal links a PDF; the anchor recorded on chain is the text, and it matches.

### 12.3 The guardrails script

What the page says it checks (section 2 item 14) comes from the script's documentation, `IntersectMBO/plutus` `cardano-constitution/README.md` at `99ca4969`, clauses S01 to S12, and from Appendix I section 1 of Cardano Constitution 2. It was not established by reading the deployed script.

### 12.4 The texts

Cardano Constitution 1 and 2 and the two drafts use one heading style; the Interim Constitution puts its articles one level lower. The page and the comparison treat a part ("PREAMBLE", "ARTICLE …", "APPENDIX …", "DEFINED TERMS", "INTRODUCTORY NOTES") as one level whichever style the file uses.

## 13. Penpot, prototype and checks

### 13.1 Penpot

File [`1694.io — 31 Constitution (optimized)`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=e2695525-2faf-80c4-8009-0c87d8d85c76&page-id=1e9ef4a0-42a4-5d9d-95fb-a2d8af39c0c1), page `31 Constitution`, revision **70**: 160 boards, 24,510 objects (revision 49 had the 128 approved boards; #611 added 32 below them and changed none; revision 70 is [#608](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/608), which linked the drawn parts to the library, below), linked to `1694.io — Shared design library (optimized clean)`, as Pulse is. The [manifest](assets/constitution-boards.json) lists every board with its ID, state, width, theme and language. The boards are not in `1694.io 2.0`, which is too heavy to open in a browser (decided for Pulse on 3 December 2026).

| Rows | Boards |
| --- | --- |
| The reading page: default; an older version; a version not ratified; the Interim Constitution; loading; source unavailable; a version whose text cannot be fetched; hash does not match; version history | 9 states × 375, 768, 1280 × light, dark |
| The comparison: default; choosing versions; the same version twice; no differences; text cannot be fetched; at a change; a long change opened; removed and moved sections; all text shown | 9 states × 375, 768, 1280 × light, dark |
| 1536 | the reading page and the comparison, light and dark; side by side, light |
| Side by side | 1280 light and dark |
| Languages | the reading page in German, Swahili, Vietnamese, Japanese and Chinese at 1280 and 375, light; Japanese at 1280, dark; the comparison in Japanese at 1280 and German at 375 |
| #611, section 7.1 (proposed): the ledger cannot be reached; its constitution is not in the history; an older version chosen (top, and at Version history) | 4 × 375, 768, 1280 × light, dark |
| #611: 1536 | the ledger cannot be reached, light and dark |
| #611: Try again checking, checked again, confirmed | 3 × 375 and 1280, light |

Boards of a state that does not change the top of the page show one screen at the position the state is about (the history, a change); the comparison's default boards show the first 2,600 px. The full pages are in the prototype.

**Prototype ([`12 Prototype` of `1694.io 2.0`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=6777a122-d2ec-582c-86e2-35ba65969e18&board-id=faff53ad-edb3-53ab-b2f8-ae59e6b25ea6), revision 3355).** The placeholder `Constitution (to build)` keeps its ID, place and layer position and is now the page, `Constitution`, at 1280 light; so Constitution in the Learn menu, in the mobile menu and Read the constitution on CIP-1694 open it, as before. A new board `Constitution: compare` is added to the right of the last board; Compare with the version before and Compare open it, and its Constitution crumb goes back.

**Library.** The page reuses the shell, the badges, buttons, cards, alerts and the Pulse figure card style. Its own five parts are library components since [#608](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/608) (7 December 2026), section 13.1.1.

#### 13.1.1 The Constitution parts in the library ([#608](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/608))

The five parts are native components on the page `11 Library — Constitution` of `1694.io — Shared design library (optimized clean)`, revision **41**: one variant container per part, and one main for each variant in each theme, 40 in all. Every drawn part in view on the 160 boards and on the two prototype boards (`Constitution` and `Constitution: compare` of `12 Prototype` in `1694.io 2.0`, revision **3395**) is now a copy of its main: **587 copies on 118 boards**. The [component manifest](assets/constitution-library-components.json) lists each component's ID, main, variant, copies and the board it was drawn from; the [board manifest](assets/constitution-boards.json) lists the copies on every board.

| Part | Variants (each in light and dark) | Copies |
| --- | --- | ---: |
| Version picker | closed: in force, not ratified, neutral, not chosen; open: all versions | 194 |
| Version list item | default: not ratified, neutral; current: in force; text unavailable: not ratified | 218 |
| Change bar | with side by side; without side by side (768); narrow (375) | 42 |
| Fold control | paragraphs; sections; opened | 43 |
| Comparison section | added; removed; changed; moved; changed and moved | 90 |

How the parts are drawn and linked:

- **One source.** A copy differs from its main only where its board does: its words, its position and width, and on the language boards the CJK fonts and script runs. Paint and type styles are not overridden, so a change to a main's colour, badge or text style reaches every board. The exceptions are ten paint overrides: the Show only what changed switch turned off on the four All text shown boards at 1280 and 768, and the two segments of the change bar on the three Side by side boards. A part's ID, geometry, text and paint on each board are what they were before.
- **The status badge is a variant.** `status` follows the badge: in force (green), not ratified (red) and neutral (grey: Replaced, Interim and #611's Status not confirmed share it). A picker with no version chosen (#611) is `not chosen`; the open picker lists all versions.
- **A section of the comparison is its head**: the rule, the article line, the title, the state badges and, for a moved section, "Was Section 2, Article V.". The text below it, with its inserted and deleted marks, differs on every board and stays drawn in the section's group. A section whose head is above the board's edge, or an unchanged section shown with All text shown, has no copy; nor has a list item of which only its rule is inside a cropped board (six).
- **Optional layers are hidden, not drawn twice.** Where some boards show a layer the main does not (a wrapped second line in Japanese, the Interim item's No governance action), the main carries it hidden and those copies show it; a copy hides a layer its board does not show. 578 such layers are hidden in copies; the boards look as before.
- **Four variants are on no board yet** and are drawn from their nearest main: the fold control for sections ("4 unchanged sections") and opened ("Hide", keeping the right edge of Show); the section that only moved (changed and moved without the Changed badge); and the list item whose text cannot be fetched (not ratified with a Text unavailable warning badge, placed and sized as the prototype draws it in the `state=nofetch` history). Their labels are measured in Chromium with the prototype's fonts and given the boards' one-line allowance (width × 1.07 + 8 px).

The library was written from snapshots of the three files at library revision 39, Constitution revision 69 and `1694.io 2.0` revision 3394. Each write checked the revision and the page against the snapshot, sent `revn` and `vern` with Penpot's server validation on, and was read back before the next ([`write_constitution_library.py`](checks/write_constitution_library.py)): library 39 to 40, Constitution 69 to 70, `1694.io 2.0` 3394 to 3395. Penpot's editor validator then found that revision 40 had put the 360 layers of the 40 mains at the page root (the change list added each layer before its main, and Penpot places a shape whose parent does not exist yet at the root); the mains listed them correctly, so nothing looked wrong. Revision 41 gives each layer back its main and changes nothing else; the planner now adds parents first, and the checker tests parent and child links both ways. Revisions 42 of the library and 71 of the Constitution file only store Penpot's text layout (`positionData`) for texts that had none, saved by the editor when the files were opened to validate them. Every read-back passed [`check_constitution_library.py`](checks/check_constitution_library.py). The plan is made by [`constitution_library.py`](checks/constitution_library.py) and tested by [`test_constitution_library.py`](checks/test_constitution_library.py). A review on 7 December 2026 hardened the tooling without changing its output: the planner refuses path data whose numbers are not all x,y pairs (the 6,142 path strings on the three pages all are), a version picker with no version name and a parent cycle, instead of shifting a path wrongly, failing with an index error or never finishing; `render_pulse_library.py` refuses a `PENPOT_RENDERER` other than `wasm` or `svg`; the writer's page and board guards and the repair are tested. `11 Library` of `1694.io 2.0` is not the source and is unchanged.

### 13.2 Checks

| Check | Result | Method |
| --- | --- | --- |
| Prototype journeys | 151 of 151 pass, with the #611 journeys and scans (6 December 2026) | [`checks/constitution_prototype.py`](checks/constitution_prototype.py) in Chromium at 1280, 375 and 320 px, reduced motion. Firefox and WebKit not run |
| Automated accessibility scan | no violations | axe-core 4.10.2, WCAG 2.0 to 2.2 A and AA rules, 8 addresses at 1280 and 375 px, three of them #611 states |
| Nothing scrolls sideways at 320 and 375 px | pass | part of the journeys, the reading page, the comparison and every long change opened |
| Library parts linked ([#608](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/608)) | 587 copies of the 40 mains on 118 boards resolve to their component, main and layers; every shape that was on the boards keeps its ID, paint, text and geometry; only transparent copy frames and hidden layers are new | [`check_constitution_library.py`](checks/check_constitution_library.py) on the files read back after the write and after the repair (7 December 2026) |
| Boards unchanged by the relink (#608) | 162 of 162 pixel-identical before and after: the 160 boards and the two prototype boards | [`render_pulse_library.py`](checks/render_pulse_library.py): Penpot's WASM canvas for 142 boards, its SVG renderer (`PENPOT_RENDERER=svg`) for the 19 full reading pages (7,619 to 12,712 px tall) and the prototype's reading page, on which the canvas does not finish; each board compared with a render from the same renderer |
| Penpot's validator (#608) | The library: nothing new, 208 findings, all on pages older than #608 (96 `invalid-main-instance-name`, 112 `root-copy-not-allowed`), as #551 recorded; none on `11 Library — Constitution`. `1694.io — 31 Constitution (optimized)`: no findings. `1694.io 2.0` not validated: validating the whole file crashed the browser for [#551](551-pulse-library-contract.md#verification-and-limits); its two boards are covered by the read-back and the renders | `debug.validate()` in Penpot's editor, headless, read-only, after the repair |
| Boards render in Penpot | 128 of 128 render with no errors; the 32 #611 boards render with no errors and no text outside its box. Three one-line headings ("Cardano憲法", "Cardano 宪法") measure wider than their box and are not cut | Penpot's own renderer, every board, with every text block measured against its box |
| Contrast of the change marks | pass | computed from the tokens (section 6.2) |
| History against the chain and the repository | pass, by Q | section 12. A person's check is still owed |

Not checked: a screen reader; real Safari; native review of the translations; the comparison method against a reviewer's reading of what changed between 1.0 and 2.4.

## 14. Acceptance criteria for implementation

The build is split into [UI Build 3.22](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/602) to [UI Build 3.30](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/610).

1. `/learn/cardano-governance-constitution` shows the version in force with the regions of section 3, rendered on the server.
2. `?version=` shows that version with its notice; an unknown value shows the version in force.
3. Version history lists every version that reached the chain, newest first, including those not ratified, each with status, epochs, hash and its governance action link (the Interim Constitution with none).
4. Each text is fetched from its anchor through our IPFS gateway, checked against its hash, kept, and shown with the result of the check; a fetch failure and a hash mismatch show the states of section 7.
5. `?from=&to=` shows the comparison of section 6 in either order; the same version twice, no differences and a version not fetched show the states of section 6.3.
6. Every rule of section 6.2 holds and is tested.
7. The page meets section 8 at 320, 375, 768, 1024, 1280 and 1536 px without sideways scrolling, and section 9.
8. Strings come from the translation files; the constitution text is never translated.
9. (#611, proposed) When `ledgerStatus` is `unavailable` or `unmatched`, the page behaves as section 7.1: its own explanation, the history in the response's order with Read this version, no In force claim and nothing that needs the version in force; a valid `?version=` and its text state survive Try again and recovery; recovery with no version chosen selects `inForceVersionId`; no answer from another network is used. The view and the request are `frontend/src/lib/constitutionHistory.ts` and `frontend/src/services/requests/getConstitutionHistory.ts`, with the HTTP fixtures in `frontend/cypress/fixtures/constitution/`.

## 15. Amendments to other specs, made in the same merge request

| Spec | Change |
| --- | --- |
| [01, the redesign brief](01-redesign-brief.md) section 3.1 | A row for `/learn/cardano-governance-constitution`, which was not in the route inventory |
| 01 section 4 | The sitemap line points to this spec |
| 01 section 7 | A row for the page in the coverage matrix |
| [03](03-design-system-and-shell.md) section 6.3 | The Constitution is designed here; the placeholder board is replaced |
