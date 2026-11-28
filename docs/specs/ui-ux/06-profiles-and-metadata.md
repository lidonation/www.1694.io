# 06 — Profiles and metadata

Design specification for [#240](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/240). **Design only:** this document does not implement or validate the application.

| | |
| --- | --- |
| Status | Ready for documentation review; design approval and the recorded open checks remain pending. Proposed #301 operational fetch budgets and #302 publication limits recorded 28 November 2026; Preview acceptance remains open. |
| Review baseline | Documentation review: 22 November 2026. Design-pass evidence checked against the revision-1736 read-back; existing application-code baselines below remain historical and were not revalidated by this docs-only pass. Design approval and the open checks remain pending. |
| Target | Branch from and merge into **`release/2.0.0`**, not `dev` |
| Code baseline (#302 proposal) | `release/2.0.0` at `5040b74be87a518c14be27871c90faf042f66a6d`, read 28 November 2026; builder proposals under Darlington's #302 implementation delegation, not new product approval |
| Code baseline (#301 proposal) | `release/2.0.0` at `2658a4a4c669142c9c1b72c18bd531b356c99186`, read 28 November 2026; proposed by the builder, not a new product approval |
| Code baseline (historical) | Working tree on `docs/240-profiles`, HEAD `2b89f27916449428753ee29063a2b3d14768fb54`, 18 November 2026 |
| Dependencies | [01 — brief](01-redesign-brief.md), [02 — brand](02-brand-and-logo.md), [03 — system and shell](03-design-system-and-shell.md), [04 — wallet and ownership](04-wallet-and-ownership.md), [05 — discovery](05-drep-discovery.md) |
| Approved decisions | Two steps: **Edit → Review and publish**. Details and links share the Edit page. Ownership verification reuses #238, not a third editing step. A profile Notes tab is approved; its content belongs to #242 |
| Design source | Penpot `1694.io 2.0`, publication read-back **revision 641**, pages 15 Profiles and 12 Prototype; references and evidence below |
| Amended | 19 November 2026, with [spec 07](07-activity-and-governance.md): section 13. Voter tab label on the boards, default explorer, and the page 15 prototype links. Penpot revision 768. Again on 19 November 2026, with [spec 08](08-notes-and-publishing.md): section 14. The Notes tab is designed; five Notes boards on page 15. Penpot revision 824. On 21 November 2026, design pass [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367): the automatic option's three tabs, its Delegators and its Timeline, and the notice before a new picture is uploaded are drawn; 43 boards added on page 15. Penpot revision **1693**. Section 16.6 |

Historical baselines in specs 01–05 describe what was read at the time; they do not change this release target. Requirements below are proposed build behaviour unless explicitly identified as existing. Pending evidence is not a pass.

## 1. Scope and boundaries

A visitor can understand a DRep's identity, self-published position and voting record, inspect delegators, and reach a voter page. An owner can edit, review and publish metadata without navigating four numbered pages. The public profile remains readable throughout ownership or metadata failures.

- **#240:** public DRep profile, owner controls and metadata workflow, Delegators, voter overview and delegation history.
- **#238:** connect/sign in, ownership checks and proof, network/account/session interruptions, transaction-signing machinery and delegation. Reuse its states and language; do not invent another verification wizard here.
- **#241:** Timeline, Votes and voter Impact. This document specifies their navigation entry points only, not their content or metrics redesign.
- **#242:** profile Notes content, read permissions and writing/editing notes. Adding the tab does not make restricted notes public. The global `/dreps/notes` feed was deferred under the brief (decision D5); since 21 November 2026 [spec 08](08-notes-and-publishing.md), section 3.1, governs it: Darlington decided it is a linked and designed page, linked from the footer only.
- No new social following, private profile metadata, grants, project/team profiles or script-wallet signing support is implied.

## 2. Current implementation: facts and gaps

Paths below are relative to `frontend/src/` unless otherwise stated.

| Area | What the inspected source does | Design implication |
| --- | --- | --- |
| Profile route | `app/[locale]/dreps/[drepid]/page.tsx` uses `useGetSingleDRepQuery` and `DynamicDRepProfileCard`; layout handles a 404 and renders profile tabs | Preserve deep links; distinguish not found from service failure |
| Tabs | `components/atoms/DrepTabGroup.tsx` has Profile, Timeline, Votes, Delegators; it writes a last-tab local-storage key | Notes is new. URL must decide the selected tab; shared links must not silently open a remembered tab |
| Identity and details | `DynamicDRepProfileCard.tsx` uses embedded metadata or `useGetDRepMetadataQuery`; reads `givenName` with `dRepName` fallback, renders status, voting power, live stake, delegation count, references and metadata | Missing metadata is not a missing DRep. Keep chain data available |
| Ownership | Profile/layout check the claimed-profile context; the card considers scripted and automatic options claimed for presentation | This is not sufficient proof of permission. Use spec 04's explicit ownership states; script-based does not mean identity verified |
| Participation | The card uses `useGetDRepParticipationQuery` for total actions, participation and non-participation, then computes percentages | Do not relabel it as last-six-epoch turnout from the directory. The window was **decided on 21 November 2026** (section 15.7.1): every governance action that closed while the DRep was registered, labelled "since registration". Zero/missing denominator is not 0% participation |
| Editing | `UpdateProfile.tsx` collects name, bio, email, payment address, objectives, qualifications, motivations and image. Its schema requires a non-empty name, but email/address are optional strings and image is `z.any()` | Stronger validation is a build requirement, not existing assurance |
| Existing steps | `UpdateProfileStep2.tsx` handles ownership signatures/witness checks; `UpdateProfileStep3.tsx` edits references; `UpdateProfileStep4.tsx` reviews metadata and opens submission | Collapse navigation, not the security checks. References move into Edit; proof reuses #238 |
| Local draft | `metadataJsonLd` and `metadataJsonHash` in IndexedDB, plus local-storage `isUpdating`; the layout attaches a before-unload warning | These keys are not scoped by account, DRep or network. A warning is not evidence of autosaving every keystroke |
| Image upload | `UpdateProfile.tsx` uploads a changed file via `postAddAttachmentToIPFS` while saving profile details, before the final metadata transaction | Existing “saved locally” language can conceal an external upload. Proposed flow must make uploads explicit |
| Hosting/submission | `SubmitMetadataModal.tsx` offers Self Host (default) or Host on IPFS, downloads JSON, calls `postMetadata` for self-host validation, builds a certificate and invokes `signAndSubmitTransaction` | Hosting, signing, sending and confirmation need separate truthful states |
| Validation gap | `handleValidation` throws when `status` is truthy, but a response with `valid: false` and no status does not explicitly prevent certificate construction | Publishing must require a positive validation result; do not claim the current UI enforces this |
| Completion | Step 4 routes directly to success if `isUpdating` is absent; successful callback clears draft and may include a hash | “No changes”, submitted, confirmed and indexed must not share an unconditional success claim |
| Delegators | `DRepDelegators.tsx` reads `page`, `sort`, `order`; sorts by power/epoch and links stake addresses to voter pages | Keep these controls and URL state; empty and failed fetch are distinct |
| Voter overview | `VoterWalletStats.tsx` and `VoterDelegationHistory.tsx` show stake/delegation and history. History labels its first row Current and links transactions to Cexplorer. `VoterDashboardTabs.tsx` labels the tabs Profile and Impact | Do not infer current delegation solely from array position without a data contract. Tabs read Overview and Impact. Transactions open in the reader's chosen explorer, Cardanoscan by default (spec 04, section 15) |
| Voter fetch | `useGetVoterDataByIdentityQuery.ts` exposes data/loading but not query error to its consumer | Designed retry/error states need hook/API integration |

Other reusable source: `components/atoms/MetadataViewer.tsx`, `MetadataEditor.tsx`, `ProfileUploadCard.tsx`, `ProfileSubmitArea.tsx`, `components/organisms/NewProfile.tsx`, `lib/metadataProcessor.ts`, `lib/indexedDb.ts`, `hooks/useGetDRepDelegators.ts`, and `components/voters/VoterDashboardTabs.tsx`.

## 3. Route mapping and navigation

Routes are shown without their locale prefix. Preserve the active locale and network in actual navigation. Dynamic segment names are implementation names, not literal path text.

| Existing route | Proposed use |
| --- | --- |
| `/dreps/[drepid]` | Profile overview; canonical public destination |
| `/dreps/[drepid]/delegators` | Delegators, with page/sort/order in URL |
| `/dreps/[drepid]/timeline`, `/votes` | Retain, owned by #241 |
| No profile-specific Notes route today | Add `/dreps/[drepid]/notes` with #242; do not point the tab at the global feed |
| `/voters/[voterId]` | Voter overview and delegation history |
| `/voters/[voterId]/impact` | Retain, owned by #241 |
| `/dreps/workflow/profile/new` | Claim/start entry; reuse ownership flow, then open Edit with the selected DRep |
| `/dreps/workflow/profile/update/step1` | Retain as the Edit route for this redesign; details and references together |
| `/dreps/workflow/profile/update/step2` | Compatibility entry to #238 proof only when required, otherwise Edit; never a visible numbered editing step |
| `/dreps/workflow/profile/update/step3` | Compatibility entry to Edit, focused on Links |
| `/dreps/workflow/profile/update/step4` | Retain as Review and publish; recheck prerequisites before opening |
| `/dreps/workflow/profile/success` | Result/recovery view; render from known operation state, never from route or hash query alone |

Route reuse avoids unnecessary URL churn; the displayed progress has exactly two steps even while legacy paths exist. Direct entry without a selected DRep/draft must offer recovery to the appropriate profile or Edit, not publish an empty payload. Do not place draft contents, signature material or tokens in URLs.

Profile navigation: **Profile · Timeline · Votes · Delegators · Notes**. Timeline/Votes/Notes destinations need their owning implementations before being presented as working links. Voter navigation: **Overview · Impact** (confirmed by Darlington on 19 November 2026; the page 15 voter boards read "Profile · Impact" until revision 722 and now match this document). These are navigation links with `aria-current`, not in-page widgets pretending to change the URL. Because each tab is its own page, the DRep's name is the `h1` on all five profile tabs and the shortened stake address, in `title-xl-mono`, is the `h1` on both voter tabs; the tab's name is an `h2` that is not drawn, and the tab's content is a section named by it (spec 03, section 2.2.1; decided 20 November 2026).

**An automatic option has three of the five** (decided by Darlington, 21 November 2026; section 16.4): **Profile · Timeline · Delegators**, in the frame's own order. Votes and Notes are not offered for Always abstain or Always no confidence.

“Back to DReps” restores the directory URL (search, sort, filters, page) when available, as in spec 05. On a directly opened profile it falls back to the directory. The browser Back button must still work. Delegator → voter → DRep is a real navigable path, not a modal trap.

## 4. Public DRep profile

### 4.1 Hierarchy and provenance

1. Breadcrumb/back link, identity (name or explicit missing-name fallback), avatar fallback and copyable ID.
2. Text badges for Active/Inactive, Retired, Script-based or Automatic option as applicable; “Your DRep” when known. Claim status is separate from registration/activity and is not an endorsement of claims or competence.
3. Primary delegation action, following spec 04. If already delegated, say so rather than inviting a duplicate action. A retired DRep uses the existing agreed warning/“Delegate anyway” path, not a silently disabled action.
4. Voting power, live stake, delegator count and participation, each with a clear definition and unavailable state. The definitions of voting power and live stake, and the window of participation, were decided on 21 November 2026 (section 15.7). Link delegator count to Delegators and voting record to Votes. Never turn missing values into zero.
5. DRep-authored bio, objectives, motivations and qualifications. Preserve author language; translating the UI does not translate the author's statement. Long content wraps and remains readable; links must not overflow the page.
6. Links and metadata provenance: chain-sourced identity/status/figures distinguished from DRep-supplied name/statements/references. An external metadata-file link is offered only when a valid source URL is available. Copy the whole ID, not the ellipsized display.

Use CIP-129 for the primary public ID consistent with discovery; retain an explicitly labelled legacy representation where needed. Do not confuse an automatic option's label with a human DRep name. Claiming is not available for automatic options. Script-based profiles remain readable; do not promise a general script-owner edit flow that has not been implemented.

### 4.2 Ownership band

Place the spec 04 ownership band near the profile actions, separate from public content. Visitor, Checking, Not owner, Owner/not claimed, Owner/claimed and Unavailable keep that specification's semantics. **Checking and Unavailable show no owner action**, not a guessed enabled Edit button. Owner/claimed has Edit profile and Write a note; the latter belongs to #242. Owner/not claimed has Claim profile. Recheck permissions at every write boundary, not merely when the button is drawn.

Only the matched owner sees a draft/resume notice. Public visitors always see published metadata, never browser draft contents. Discard affects the local draft only and asks for confirmation; it is not a profile deletion action.

## 5. Delegators and voter overview

- Delegators show stake address, voting power/stake under an accurately defined label, delegation epoch and a voter-profile link. Preserve power and epoch sorting and pagination. Sorting resets to page one; browser navigation restores the URL state. Counts are stake addresses/records, not a claim about unique humans.
- At narrow widths use stacked, labelled rows/cards rather than an unreadable squeezed table. The address copy action and profile link remain separate targets.
- Voter overview shows public chain identity, stake, delegation status/current target and available history. “Your voter page” is an authenticated shortcut under #238; it does not imply that public chain history at a shared voter URL is secret.
- Distinguish a DRep target, Always abstain and Always no confidence. Do not manufacture a person-profile link for an automatic option or treat it as no delegation.
- History shows target, date, epoch and transaction link; identify the current target from an authoritative field/contract, not an assumed first result. Explain external explorer destinations and use the current network. The explorer is the reader's preference, Cardanoscan by default ([spec 04, section 15](04-wallet-and-ownership.md#15-site-preferences)); the boards say "Transactions open in Cardanoscan."
- Do not expose off-chain email, login identity, account labels or restricted notes through voter or delegator rows. No voter-edit/claim workflow is introduced here.

## 6. Owner workflow: two steps

### 6.1 Edit

Title: **Edit profile** (or **Create profile** on initial claim), with selected DRep ID and visible draft state. Progress reads **1 Edit → 2 Review and publish**.

One page contains:

- **Details:** name (required), image, objectives, motivations and qualifications. Email and payment address are under Advanced; an existing bio and other extra fields remain preserved and editable through the JSON-LD editor. Mark optional fields explicitly. Do not silently fill and publish the connected payment address merely because the existing code supplies a default.
- **Links:** repeatable label and URL pairs with Add link/Remove link. Adding/removing does not navigate to another step. Avoid silently collapsing duplicate labels into an object and losing a reference; show a useful validation message or preserve distinct entries.
- **Advanced metadata:** preserve existing unknown supported fields on round trip. Keep raw JSON editing secondary, with parsing/schema errors and a warning about interoperability; do not silently drop extra fields or certify GovTool compatibility.
- **Actions:** Review changes (primary), Save draft and Cancel/back as secondary actions. Save draft is not publish. After edits, review must show the latest saved values, not a stale hash or prior upload.

Proposed validation: trim and require a nonblank name; validate optional email and payment-address syntax/network when present; validate URL schemes and render links safely; enforce documented schema/file limits at both client and server. The limits are decided (Darlington, 21 November 2026) and listed field by field in section 16.1: the picture is JPG or PNG up to 5 MB, and the text and link lengths are what CIP-119 and GovTool accept. Do not take limits from board dimensions or call current optional-string validation sufficient. Invalid input stays on Edit with an error summary and messages linked to each field.

### 6.2 Review and publish

Readable change summary first, not a wall of JSON. Show the selected DRep, network, every changed public field/link (including optional contact/payment and advanced values), and a Back to editing link that returns without losing work. Clearly identify unchanged fields; the downloadable complete metadata and the advanced editor expose the full document. The sample board illustrates changed objectives and a website, with the name retained for context. Changes after review invalidate the prepared file/hash and hosting validation.

Explain the consequences before upload/signing:

- Profile metadata is public. Names, statements, email, payment address and links included here may be copied by others.
- Hosting a file is not an on-chain update. IPFS content may remain retrievable after a draft is discarded or an anchor is replaced; do not promise deletion.
- Updating the on-chain anchor requires a transaction and a network fee. It does not delegate stake or cast a governance vote. Ownership proof is a separate no-fee signature under #238.

Present the existing two hosting choices without concealing them:

| Choice | Required behaviour |
| --- | --- |
| Self host | Download the exact prepared file, enter its public URL, validate availability and matching content/hash. An explicit successful validation is required; failed, invalid and unavailable are separate outcomes. The check is made for a signed-in person only (decided 21 November 2026; section 16.5) |
| Host on IPFS | Explain that 1694.io uploads the file to configured IPFS hosting; show uploading, failed/retry and ready states. Never label upload-only completion “Profile published” |

No irreversible upload should be a hidden effect of Save draft. If the implementation cannot keep an image local until the explicit upload stage, disclose the upload before it happens and adjust the draft copy; this is a known difference from today's code. Image blobs/metadata must remain tied to the reviewed version.

**The picture, under both choices** (decided by Darlington, 21 November 2026; section 16.3). A new picture is uploaded to IPFS by 1694.io whether the metadata file is hosted on IPFS or self-hosted, and the page says so before the upload happens. A self-hosting owner hosts the metadata file only.

Final primary action: **Continue to signing**. It starts the shared transaction flow; do not add another numbered page. Show “Transaction · network fee”, the network, target DRep and metadata destination/hash. The wallet shows the actual fee before approval; a design sample is not a fee quote. Login-file/hardware paths use supported #238 signing/upload options, not a pretend browser-wallet button.

## 7. Drafts, privacy and interrupted work

These are proposed safeguards; existing global storage keys do not provide them.

- Scope a draft to account identity, DRep, network and schema version, with a timestamp and explicit saved/unsaved state. A local draft stays on this browser/device, is not a cloud backup, and can be lost when browser storage is cleared.
- Save draft reports success only after persistence succeeds. Storage denied/full/unavailable keeps the form intact, reports that saving failed, and offers a safe metadata download where possible. Do not say “Saved” on a failed write.
- Restore only a matching draft after identity checks. On wallet/account/network change, stop writes and follow #238. An old-account draft must not appear in the new account's form; retention of old-account drafts still needs an explicit policy (spec 04 leaves this open).
- Drafts from before 2.0 are discarded, not migrated (decided by Darlington, 21 November 2026; section 16.2). They carry no account, DRep or network, so they cannot be given to anyone safely.
- Leaving with unsaved changes offers Stay or Leave/discard unsaved edits; saving locally and publishing remain distinct. Session expiry or declined proof must not erase a valid matching draft.
- Detect a changed published base version before publishing a stale local draft; offer review against current metadata rather than silently overwriting someone else's update. This requires a version/hash contract.
- Never store private signing keys in drafts or include authentication tokens/signatures in downloadable draft exports. Signed metadata has its own format; do not conflate it with login credentials.
- Clearing a draft does not undo an upload, submitted transaction or confirmed chain update.

## 8. Submission and recovery state machine

The UI must record enough operation state to distinguish pre-send failure from an uncertain post-send outcome. A query-string hash alone is not proof of confirmation. Repeated clicks must not start duplicate uploads or submissions.

| State | Message and next action | Draft/operation rule |
| --- | --- | --- |
| No changes | “No changes to publish”; Back to profile/Edit | Do not sign a transaction or claim a new publication |
| Preparing/validating | Explain whether preparing file, uploading or checking URL | Lock duplicate actions, retain form; do not imply transaction sent |
| Hosting failed / hash mismatch | Explain the failing stage; Retry hosting/check URL or Edit | No certificate submission until positively validated |
| Ownership/session/network blocked | Shared #238 recovery and return to Review | Preserve matching work; recheck prerequisites afterward |
| Waiting for wallet | “Waiting for wallet…”; cancellation semantics from #238 | Nothing is sent merely by opening the wallet |
| Declined / cancelled before send | “Nothing was submitted”; retry or Edit | Keep draft and invalidate stale transaction data when necessary |
| Build/sign failure | Actionable failure without raw secret-bearing errors | Keep draft; rebuild from current reviewed metadata |
| Submitted | Transaction hash, network-aware explorer link, “Waiting for confirmation” | Persist transaction identity; do not offer blind resubmit |
| Confirmation unknown / timeout | “We could not confirm this transaction yet”; Check status | Do not label failed; reconcile original hash before retry |
| Confirmed, profile not refreshed | “Transaction confirmed. Profile details are still updating”; View profile/Refresh | Preserve confirmed receipt; do not invite a duplicate update |
| Published/indexed | “Profile updated”; View profile | Retire the matching draft only; do not delete unrelated drafts |
| Confirmed rejection / expiry | Explain verified outcome and offer return to Review/rebuild | Revalidate source, network, ownership and prepared content before retry |

A reload after send resumes status checking using the original operation identity. If the current implementation cannot persist/reconcile this, show the limitation and transaction receipt, not a “retry” that blindly sends again. The exact confirmation/indexing sources and retention period need implementation design; they were not proven by this source inspection.

## 9. State matrix

This is required behavioural coverage, **not a claim that every row has a rendered board or test**.

| Surface | States | Key assertion |
| --- | --- | --- |
| Public profile | Loading; loaded; not found; request failed | Failure is not 404 and not empty |
| Metadata | Present; absent; failed to fetch; malformed; long content; broken image | Chain identity remains available; retry only when meaningful |
| DRep kind/status | Active; inactive; retired; scripted; automatic option | No false person/claim/participation controls on options |
| Ownership | Visitor; checking; not owner; owner/not claimed; owner/claimed; unavailable | Follow spec 04; no permission guessed from claim chip |
| Delegation | Not delegated here; your DRep; unknown current delegation | Shared confirmation flow, no guessed “Your DRep” |
| Delegators | Loading; populated; empty; error; paging/sorting | URL state preserved; empty differs from failed |
| Voter | Loading; delegated; undelegated; automatic option; empty history; error/not found | No fabricated current target or zero balance |
| Edit | New; existing; restored draft; dirty; saved; invalid; storage failure; changed account | No cross-profile draft leak |
| Review | Unchanged; ready; self-host invalid/unavailable; IPFS uploading/failed; stale base | Review exactly what will be published |
| Submission | Every row in section 8 | No duplicate transaction and no premature success |

Freshness, if exposed, follows spec 05's agreed threshold (over 24 hours since successful update or two or more epochs behind). Do not display an invented timestamp, label missing metadata as stale, or apply an unsupported freshness check without an API timestamp/epoch.

## 10. Responsive, accessibility and localisation

Use spec 03's semantic colour/type/spacing roles and shared components, with spec 02's brand; do not introduce one-off theme colours. Support light and dark. Reference widths are 1280, 768 and 375 px, with no page-level horizontal overflow. The eventual board coverage must be reported separately from this requirement.

- Desktop identity/sidebar and content can sit side by side; narrow layouts stack identity, actions, figures, navigation and content in reading order. Long translated names, IDs, URLs and owner notices must not obscure actions.
- At mobile widths, offer a labelled section selector or accessible scrollable navigation with all five destinations reachable. Selection changes route; keyboard users can reach every destination. Do not hide Notes behind an undiscoverable clipped row.
- Edit remains one page on every width. Field labels/errors stay visible; links do not become a new mobile wizard. Stack action buttons; sticky actions, if used, must not cover fields, errors or the mobile keyboard.
- Headings follow spec 03, section 2.2.1, which holds the outline of each page of this spec (one `h1`, then `h2`, then `h3`; text written by the DRep starts at `h4`). Table headers where tables are used, labelled controls, field/error associations and error-summary focus. Focus follows route changes and returns sensibly after closing shared dialogs. Use spec 03's visible focus ring and target sizes.
- Copy announces “Copied” without moving focus; errors announce failure and allow manual selection. Loading, save/upload progress and transaction status have live text; never rely on spinner/colour alone. Avoid repeatedly announcing unchanged polling results.
- Numeric text uses locale formatting and units. Dates use the selected locale, not hardcoded `en-US`. Full identifiers remain accessible and selectable, with distinct copy/open controls.
- Six-language UI follows the project scope. Long author statements are not auto-translated. Translation samples are not native-speaker approval. Keyboard, screen-reader, zoom/reflow and reduced-motion behaviour require browser testing; Penpot cannot establish them.

### 10.1 At 1536 px

Decided by Darlington on 19 November 2026: the large-desktop tier of 1536 px applies to every page (spec 03, section 2.4). Checks for these boards are in spec 03, section 11.1 (revision 880).

| Screen | What the width is for | Rule at 1536 px | Board |
| --- | --- | --- | --- |
| Profile frame (identity, Delegate, figures, tabs) | Nothing new | The same frame across the 1440 px content: identity at the left margin, Delegate at the right, four figures each a quarter, five tabs. It is the same on all five tabs, so the page does not jump between them | every board below |
| Profile | **Two columns of side cards** | The statement keeps its place and does not widen: its column is 656 px, a little under the 680 px its text has at 1280 px. The side cards, 348 px each with a 24 px gutter, stand in two columns beside it instead of one stack: Voting record and Where this comes from in the first, Links in the second. A card goes into the shorter column, in source order: with no links, Where this comes from stands beside Voting record, and a claim prompt takes the next free place | [`Profile — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=db24d758-99a3-5fdc-b6ad-82a139451c84&board-id=48c15b39-a742-54b3-bdc8-e478846b594f), [`Profile — 1536 — dark`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=db24d758-99a3-5fdc-b6ad-82a139451c84&board-id=53f05191-3103-5903-9c8c-200e8b643635) |
| Delegators | **More columns of the table** | Stake address, Stake, **Share of voting power** (new: the delegator's stake as a percentage of this DRep's voting power, two decimals, "<0.01%" below that), Delegating since (the date) and **Epoch** as two columns where 1280 px has one cell "Epoch 571 · 14 March 2026", then Voter page at the right edge. The share is derived from the stake and the voting power in the profile frame; it sorts as Stake does. 24 a page, unchanged | [`Delegators — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=db24d758-99a3-5fdc-b6ad-82a139451c84&board-id=85eff796-fb16-5844-83f5-332b7f7c955d) |
| Voter, Overview | **Two columns** | Delegates to on four columns of the grid (464 px), the delegation history beside it on eight (952 px), each under its heading, so both are on the first screen. The card takes its stacked form (name and ID, status, Open profile); the history table keeps its four columns | [`Voter — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=db24d758-99a3-5fdc-b6ad-82a139451c84&board-id=08cb522f-f73c-5e39-b48d-de4d4dcf4e92) |
| Edit profile | **Margins: a form does not grow** | The form keeps its 720 px and the guidance column (On this page, Public by design) stays beside it; the rest is margin. Fields wider than 720 px would only lengthen the lines of a statement | [`Edit profile — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=db24d758-99a3-5fdc-b6ad-82a139451c84&board-id=28c9d61f-fcdc-5d6e-a9c5-65e875425d31) |
| Review and publish | The same | As Edit profile: the summary and the hosting choice keep the form width | [`Review and publish — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=db24d758-99a3-5fdc-b6ad-82a139451c84&board-id=e42da436-f396-5b7a-a836-f96d1e94c337) |
| Profile update dialogs | Nothing | 480 px, centred (spec 04, section 3.1) | [`Profile update: claim — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=db24d758-99a3-5fdc-b6ad-82a139451c84&board-id=e2faeb69-12f9-58c6-ac6a-0b856cbcb8b5) |
| Notes tab in the profile frame | Two columns of notes | Spec 08, section 5.4 | [`Notes — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=db24d758-99a3-5fdc-b6ad-82a139451c84&board-id=8b3fad5d-594e-5cc3-a695-7ed46a4630ab), [`Notes — 1536 — dark`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=db24d758-99a3-5fdc-b6ad-82a139451c84&board-id=1f36896c-939b-5410-9955-ce03d1ff328e) |

States, written and not drawn at 1536 px: not claimed, no details published, details could not load, retired, script-based, your DRep, owner and long content are the 1280 px states in this layout (the automatic option is drawn at 1536 px since revision 1693: section 16.6); the ownership band stays in the profile frame, above the two areas; loading shows its placeholders in the statement column and the first card column. Delegators none, loading and could not load, and Voter your own page, never delegated, loading and could not load, are single panels at most 720 px wide, as at 1280 px. The first claim, validation, restored draft, access denied, advanced metadata and JSON-LD editor keep the form width.

## 11. Acceptance criteria for implementation

1. Existing public profile/delegator/voter deep links remain reachable with locale preserved; proposed Notes routes are implemented with #242, and browser navigation restores directory/list state.
2. All public profile states in section 9 are distinguishable. Missing/failed metadata never replaces available chain identity with “not found”. Scripted/automatic options are handled without misleading owner or participation claims.
3. Exactly two visible editing steps exist. Links and details share Edit; ownership proof uses #238 without a third wizard step. Legacy step URLs resolve safely.
4. Every field/reference survives Edit → Review → Edit and a successful local save/restore. Unknown metadata fields are retained or an explicit incompatibility is reported, never silently dropped.
5. Public and local-draft content never mix. Account/DRep/network changes, session expiry, storage failure and reload are tested. No upload is concealed behind “Save draft”.
6. Review accurately shows public content, target/network, hosting choice and fee consequences. Self-host submission requires positive matching validation; edited content invalidates earlier validation/hash.
7. No-change, upload-ready, signed, submitted, confirmed and indexed are separate outcomes. Wallet decline preserves work. Unknown confirmation resumes checking the original transaction instead of blindly submitting again.
8. Restricted Notes remain governed by #242/#238, and voter/delegator screens add no private account information.
9. Desktop/mobile light/dark checks cover long content, empty/error states, both hosting choices and submission recovery. Keyboard-only, screen-reader status/error handling and zoom/reflow are tested in the built UI.
10. Claims in release notes and the handoff match actual test evidence. Static source inspection, design rendering and a simulated prototype are not live wallet/IPFS/chain validation.

## 12. Evidence and open limitations

### Design coverage and prototype limits

Page **15 Profiles** contains **185 boards**: the 111 public-profile boards from revision 560 plus 74 owner-workflow boards. Owner core Edit and Review have 1280 light/dark, 768 light and 375 light/dark variants. The other owner states have 1280 and 375 light variants. Owner UI localisation and non-core dark states are not drawn; public pages retain the previous language samples.

The owner slice includes first claim, validation, restored draft, denied access, failed metadata loading, advanced/JSON-LD editing, unchecked/matching/mismatching self-host URLs, claim results, draft storage failure, leave protection, image error, signing-method choice, upload failure, wallet decline, offline signing, submitted/timeout/failure/confirmed outcomes, no changes, conflict and expired session.

Page **12 Prototype** contains **83 boards** after replacing the DRep placeholder. Separate flows start at an owner profile and a claimable profile. Notes/Timeline/Votes deliberately lead to clearly marked future-ticket placeholders. Native inputs, file downloads, field entry, anchor scrolling, wallet actions and network status are not implemented by the Penpot prototype. Clicking a pending/status control advances an **illustrative simulation**, not a real operation. The offline branch omits the conditional hosting preparation animation: implementation must finish upload or URL validation before building any unsigned transaction.

Structural checks resolve all 1,291 interaction targets across generated pages and assert nine connected journeys: edit/publish, claim, self-host validation, save, leave/cancel, offline sign, delegator-to-voter, decline/recover and Notes entry. This is graph validation, not browser click execution or a live transaction.

### Published source and reproducible checks

Publication read-back is **revision 641**, captured by the guarded writer on 18 November 2026. No second clear or blind writer retry was performed. This is the captured publication revision, not a guarantee the shared file has not subsequently changed.

- [Profiles boards](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=db24d758-99a3-5fdc-b6ad-82a139451c84).
- [Connected prototype boards](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=6777a122-d2ec-582c-86e2-35ba65969e18). Start at **Your DRep profile** (`0b33c263-0063-5c44-8436-3a2962a99cb7`) or **Claim your DRep profile** (`358c7cd1-0980-5546-8ed1-7ad1ca5e597a`).

| Check | Result and scope |
| --- | --- |
| Publication integrity | Pass: signatures (type, name, rounded geometry, text and first fill) match the final generated payload on all 15 generated pages. This is not a full byte-for-byte object comparison. Legacy page 03 was preserved. |
| Interaction read-back | Pass: every one of 1,291 interactions equals the generated source; destination resolution and nine connected paths pass against revision 641. Structure only. |
| Offline geometry | Pass: generator audit reports 188,071 containment/minimum-size/non-overlap/contrast checks, zero failures; documented exclusions remain. Not browser accessibility. |
| Offline text fitting | Pass: font-based generator checks report 35,484 text nodes, zero failures. Not Penpot-native layout proof. |
| Final native renders and validator | Pass for the sampled slice at revision 642: eight Edit/Review variants and five recovery states rendered and inspected. Native `debug.validate()` returns `{}`; `debug.validate_schema()` returns the validated file without exception. See recheck evidence below. |
| Browser prototype journeys | Pass: ten actual hotspot transitions at revision 642, including the seven-transition owner publish simulation and leave, self-host entry and wallet-decline alternatives. Fields, keyboard behaviour, downloads and external services remain untested. |

Representative page-15 source boards for native recheck:

| Screen | 1280 light / dark | 375 light / dark |
| --- | --- | --- |
| Edit profile | `171cef19-2ce7-5eac-ac69-20f3e29b1a13` / `2e5862a8-cb59-551e-bae2-41af723a8837` | `aafd269c-79a9-56ca-9024-79713c3aa386` / `b13fa7df-5e69-5a0b-9457-af65fd65620d` |
| Review and publish | `bfa1a979-2c7f-57f9-9a14-6823fe07ff27` / `7e907b79-fcff-5be1-ab2e-c7dd4b6ac104` | `cc897a5b-b6af-59ea-9537-ceacbb56dd07` / `6da6b62a-e7d5-5371-b1df-c11d6bad0b76` |

Durable evidence in this design conversation's Files: publication read-back `5505baef234c4baf8b14dd2e4699ea2c`; final payload `cad49d2d8d4840d48fe721d180e33bd0`; guarded writer `507f20a0d4194a8ab356c88277a37d1b`. These identifiers do not grant access; request the artifacts from the design conversation if needed. The continuation verified signatures and interaction data from that captured read-back. Native recheck method: render named boards with Penpot's own `render.html`, wait for fonts, inspect actual screenshots, compare text bounds using `renderfit.py`, then run workspace `debug.validate()` and `debug.validate_schema()`. Do not run the writer again to validate.

No independent visual reviewer or native-speaker approval is claimed. Sampled rendered critique is complete; browser accessibility and implementation parity remain unverified.

This specification was grounded in frontend source inspection; no wallet transaction, IPFS upload, live API validation, native-speaker review or browser accessibility test was performed for it. Public profile generator samples are illustrative, not live DRep figures. In particular:

- The participation window and the meaning of live stake and voting power were decided on 21 November 2026 (section 15.7) and are no longer open. Still open: **(check: builder)** that the API's voting power and live stake fields hold what section 15.7.2 defines; and the history ordering/current-target contract and any derived voter counts/date summaries, which need confirmation against API semantics. Do not claim new six-epoch metrics are already supported.
- Freshness timestamps, positive metadata validation, scoped draft storage, conflict detection, transaction reconciliation and indexing completion may require backend/shared-client work; the frontend inspection does not prove those contracts exist.
- JPG or PNG up to 5 MB and the text and link lengths of section 16.1 are decided product limits (21 November 2026), not verified server behaviour; the server enforces them in [UI Build 7.2](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/302). The fields for which neither CIP-119 nor GovTool states a limit are named in section 16.1 and left to the builder. The metadata check is for signed-in people (section 16.5). UI validation alone is not a security boundary.
- Old-account draft retention remains open under #238; this spec requires isolation, not a new retention promise. Drafts from before 2.0 are a separate matter and are decided: discarded (section 16.2).
- Script-based ownership/publishing support, hosting durability and hash/format interoperability have not been validated. Do not advertise guarantees from static screens.
- Notes content and Timeline/Votes/Impact detail remain with #242/#241. Their tab approval does not mean their screens have been designed or implemented here.

### Native verification completed — 18 November 2026

Initial live read was revision **641**. Opening the native workspace was followed by revision **642**; the cause was not independently established (possibly native normalization). No design writer or explicit shape update was executed. Final API read remains **642**. Do not mislabel the later checks as revision 641.

- **Visual pass, sampled scope:** Edit profile and Review and publish at 1280/375, light/dark (eight boards), rendered through native `render.html` after `document.fonts.ready`. All eight revision-642 PNGs are pixel-identical to their inspected revision-641 counterparts. Hierarchy, field spacing, wrapping, primary/secondary actions, warning placement and footer continuity were inspected. No blocking visual defects found. A seemingly truncated dark-mobile footer was rechecked by cropping the actual 375×2019 image: the complete footer is present; no design correction was needed.
- **Recovery visual pass:** 375 light validation errors, self-hosted file mismatch, conflict, declined signing and confirmation timeout (five boards, revision 642). Errors remain adjacent to fields, mismatch visibly disables continuation, and transaction outcomes distinguish not sent from not yet confirmed. Other recovery sizes/themes were not visually retested here.
- **Native validator pass:** `debug.validate()` → `{}`; `debug.validate_schema()` returned the file without exception at revision 642. The token-auth browser logged notification-WebSocket authentication failures and a 401 resource; live collaboration is not verified. These did not prevent file rendering, validation or viewer navigation.
- **Executed prototype pass:** native viewer clicks on current `hotspot:` rectangles, with board-relative coordinates converted to the displayed SVG and destination confirmed from the current header. `Your DRep profile → Edit profile → Review and publish → Profile update: choose → upload → wallet → submitted → success` passed seven transitions. Three separate alternatives passed: Edit→leave, Review→check your URL, wallet→declined. Ten transitions total; these are illustrative prototype navigation, **not** wallet signing, IPFS upload, on-chain execution or application validation. Not all nine structural journeys were browser-executed.

Durable evidence (conversation Files; IDs do not grant access): eight current native screenshots and text-bound captures `23f1579fc6df410d8b8ab1faab45bb91`; five recovery screenshots/text-bound captures `b728d8ca458644dbbc85ed1ac97a6ecd`; final live read-back, validator output and reproducible click method/results `444ca344975a4dd98e72fb9e32bb01d7`. Initial revision-641 screenshot archive: `6717ab2d74324e1aacac0e54c1419b81`.

Reproduction: use the current API grant, not a password login; intercept native `/api/` requests with token auth. Native viewer now redirects to `?screen=viewer`; wait for the actual header and visible board SVG before clicking. Determine board index from reversed root shape order rather than hardcoding a historical index. Never replay publication to check it. `/impeccable-design` was unavailable; the Lido design rendered-critique workflow was used instead.

## 13. Amendments, 19 November 2026

Made with [spec 07](07-activity-and-governance.md) after Darlington's review of #241. Sections 1 to 12 describe revision 641 except where they are marked.

| Change | Before | Now, at Penpot revision 768 |
| --- | --- | --- |
| Voter tab label | The page 15 voter boards, and the Impact boards on page 16, read "Profile · Impact" while section 3 said "Overview · Impact" | Boards and document both read **Overview · Impact**, in all six languages (translations are unreviewed drafts). 28 voter boards on page 15 redrawn |
| Explorer wording | "Transactions open in Cexplorer." under the delegation history | "Transactions open in Cardanoscan.", the default of the block explorer preference |
| Timeline and Votes tabs | Placeholders owned by #241 | Designed on page 16 (spec 07). The two placeholder boards on page 15 were already retired at revision 681 |
| Prototype links on page 15 | 106 links pointed at boards on page 12 (Delegate, the breadcrumb to the directory, the Timeline, Votes and Notes tabs, Write a note, Switch account). Penpot's viewer does not follow a link to another page: it lands on the last board of the current page | 6 were pointed at the Notes placeholder on page 15 (1280 px light); the other 100 were removed. Page 15 now has 318 links to its own boards and 40 Back links, and none to another page. The journey across screens is on page 12, unchanged |

Section 12's count of interaction records (1,291, at revision 641) predates these changes and the #241 boards. At revision 768 the guarded writer's read-back resolves every link destination in the file, with none broken; the figures are in spec 07, section 14.

## 14. Amendments for Notes, 19 November 2026

Made with [spec 08](08-notes-and-publishing.md) for [#242](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/242). Sections 1 to 13 are unchanged except where this table says so. Spec 08 has not been reviewed by Darlington yet; its open decisions are listed in its section 13.

| Topic | Sections 1 to 13 say | Now |
| --- | --- | --- |
| Notes tab content | Approved as a tab; content, read permissions and writing belong to #242 (sections 1 and 12). The tab led to a placeholder | Designed on Penpot page `17 Notes` and specified in spec 08. Adding the tab still does not make restricted notes public: who can read what is spec 08, section 4 |
| Notes boards on page 15 | One Notes placeholder board at 1280 px light, the target of six prototype links (section 13) | Five `Notes` boards inside the profile frame, at 1280 px light and dark, 768 px light, and 375 px light and dark, added at revision 811 and unchanged at 824. The 1280 px light board is `ab6f92c3-8213-5d61-b2f5-dcbc777d2071`. Each profile's Notes tab links to the board of its own size. They link to the Profile and Delegators tabs of page 15; the other states of the tab are on page 17 |
| Notes tab above 1280 px | Not addressed; content capped at 1200 px (spec 03) | From 1536 px the list of notes is in two columns (spec 08, section 5.4; decided 19 November 2026). Drawn on page 17 only, at revision 849. The page 15 boards are unchanged. The 1536 px tier widens the profile frame to 1440 px on all five tabs: the 1536 px width was decided for every page on 19 November 2026 (spec 08, section 13.1, item 13a) |
| Routes (section 3) | Add `/dreps/[drepid]/notes` with #242 | Also `/dreps/[drepid]/notes/[noteid]` for one note. Writing stays at `/dreps/workflow/notes/new` and `/dreps/workflow/notes/[noteid]/update` (spec 08, section 3; the route choice is its assumption 9) |
| Write a note (section 4.2) | On the Owner, claimed band; "belongs to #242" | Opens the editor of spec 08, section 7. Nothing in it is a transaction, and the band on the owner's Notes tab says so: "Changes to profile details end in a transaction. Notes do not." On the page 15 owner boards the button has no prototype link, because the editor is on pages 12 and 17 and Penpot's viewer does not follow a link to another page |
| Restricted notes (sections 5 and 11, criterion 8) | "Governed by #242/#238" | Governed by spec 08, section 4, decided on the server from the signed-in session. Voter and delegator rows still expose none of it |
| Prototype (section 12) | Notes "deliberately lead to clearly marked future-ticket placeholders" | On page 12 the `Notes (planned)` board is replaced by `Notes`, with `Note`, `Your notes`, `Write a note` and `Note published` beside it. Counts of boards and links in section 12 predate this; current figures are in spec 08, section 16 |

## 15. Amendments, 19 November 2026: key figures and Delegating since

Asked for by Darlington on 19 November 2026. Drawn at Penpot revision **1240** on every board that carries the profile frame (pages 12, 15, 16 and 17), for example [`Profile — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=db24d758-99a3-5fdc-b6ad-82a139451c84&board-id=1f0464b5-5f11-50e1-938b-cc41b16f6db4). Nothing here is built.

### 15.1 Voting power and Delegators: share of the total, and the change

Darlington: "Voting powers and delegators should percentage of total governance numbers with a second percentage increase or decrease with color up, no change, down".

| Figure | Value | Second line | Third line |
| --- | --- | --- | --- |
| Voting power | ₳ 312.40M | "3.19% of total": this DRep's voting power as a share of all voting power delegated to DReps and automatic options, the total the directory's share column already uses (spec 05) | The change |
| Live stake | ₳ 316.31M | The change (as before, now with its arrow) | — |
| Delegators | 12,481 | "0.95% of total": this DRep's delegators as a share of all stake addresses that delegate to a DRep or an automatic option | The change |

**The change** is one percentage with three forms:

| | Shown | Colour |
| --- | --- | --- |
| Up | An up arrow and "+0.42%" | Success |
| No change | A dash and "No change" | Secondary text |
| Down | A down arrow and "−0.6%" | Danger |

1. Direction is carried by the arrow, the sign and the words as well as the colour. The accessible text is a sentence, for example "Voting power up 0.42% since the previous epoch".
2. **Decided by Darlington, 21 November 2026** (asked: relative to the DRep's own previous value? "Yes"; section 15.7.3): the change is the figure's own change since the previous epoch boundary, relative (312.40M against 311.09M is +0.42%), not the change of its share in percentage points. A change that rounds to 0.00% is "No change".
3. Shares use two decimals, "<0.01%" below that, "0%" for none.
4. When the total or the previous epoch's figure is missing, that line is left out; nothing is shown as 0. A zero total has no defined share: omit the share line rather than divide by zero. A zero previous value and positive current value has no defined relative percentage: omit the change line, keeping the current amount visible. Two known zero values mean "No change". Test zero-to-zero, zero-to-positive, positive-to-zero, and missing values separately.
5. Below 768 px the four figures stay two by two; the row is 24 px taller at every width.

### 15.2 Participation: a bar

Darlington: "Lets add a chart for this metric". Under "89%" and "41 of 46 actions" a single bar, at most 200 px wide, filled to the same share. It is decoration for assistive technology: the percentage and "41 of 46 actions" are the content. The figure is defined in section 15.7.1 (decided 21 November 2026): actions voted on, of the governance actions that closed while the DRep was registered, labelled "since registration"; the bar shows that same share. An automatic option has no Participation figure and no bar.

### 15.3 Delegators: how long

Darlington: "In the Delegating Since column lets also add number of epochs." Board [`Delegators — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=db24d758-99a3-5fdc-b6ad-82a139451c84&board-id=5ca14a4b-4455-5fbd-86d1-0da98b951705).

| Width | Delegating since |
| --- | --- |
| From 1024 px | "Epoch 571 · 14 March 2026 · 23 epochs" |
| 768 to 1023 px | "Epoch 571 · 23 epochs" |
| Below 768 px (cards) | A third line: "Delegating for", "23 epochs" |
| From 1536 px | In the Epoch column: "571 · 23 epochs" |

The number is the current epoch minus the epoch of the delegation; a delegation made in the current epoch reads "0 epochs". It needs the current epoch with the list, nothing else. Sorting is unchanged: Newest first and Oldest first already order by it.

### 15.4 Profile tab: treasury withdrawals that passed

Darlington: "the sum of budget approved vs needs to also go on the single drep pages". A card in the side column under Voting record, on the default, owner and "your DRep" profiles; board [`Profile: explanation open — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=db24d758-99a3-5fdc-b6ad-82a139451c84&board-id=88d1fe23-9740-59f3-9b95-ea82a2d692e3) shows it with its info bubble open (spec 03, section 3.1).

| Part | Amount | Meaning |
| --- | --- | --- |
| Voted Yes | ₳ 412.60M, "11 withdrawals · 83%" | Treasury withdrawals that were enacted and that this DRep voted Yes on: spending the DRep approved |
| Voted No | ₳ 64.15M, "3 withdrawals · 13%" | Enacted withdrawals the DRep voted No on: spending that passed against the DRep's vote |
| Abstained or did not vote | ₳ 18.30M, "2 withdrawals · 4%" | Enacted withdrawals the DRep abstained on or did not vote on while registered |
| Total passed | ₳ 495.05M | The sum of the three |

1. **The chart is a ring in three parts**, with the total in its centre. A ring was chosen over the alternatives because the three parts are shares of one total and there are only three of them; with more parts, or parts of similar size, a bar would be clearer. Every part has its amount, its count and its share as text beside it, so nothing is read from the ring alone.
2. Only **enacted** withdrawals count. One that expired, was dropped, or is still open is in no part. "Passed" on the card means enacted.
3. Only withdrawals open for voting while the DRep was registered count. Each is counted once, in full, by the DRep's last vote in force at the epoch boundary where it was ratified; how the same card is counted for a voter's address is in [spec 07, section 16.4, item 2](07-activity-and-governance.md#164-voter-impact-votes-by-type-of-action-and-treasury-withdrawals-that-passed) (decided 21 November 2026).
4. Colours are those of the vote badges; the labels carry the meaning.
5. A DRep with no enacted withdrawal in the record: the card says "No treasury withdrawal has passed while this DRep was registered." and shows no ring. Not shown for an automatic option, a retired DRep or while loading. These three cases are specified, not drawn.
6. The amounts on the boards are invented sample data.

### 15.5 Voter page: fewer plain figures, and no "No name provided"

Darlington: "Lets merge a couple of these uncharted number". The header of the voter page had three figures with no chart; it has two. Board [`Voter — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=db24d758-99a3-5fdc-b6ad-82a139451c84&board-id=359d0064-ca98-57ff-ab67-cdd95479598f).

| Figure | Value | Under it |
| --- | --- | --- |
| Live stake | ₳ 2,960,000.00 | — |
| Delegating since | Epoch 571 | "14 March 2026", then "23 epochs · 3 DReps in all" |

"DReps delegated to" is no longer a figure of its own: its number is the "3 DReps in all" of the second figure. An address that never delegated shows "—" and no lines under it. The charts that take the freed space are on the Impact tab (spec 07, section 16.4).

Darlington: "instead of saying no name here we can use the abbreviated drep id". On the voter page a DRep with no name is shown by its abbreviated DRep ID in the monospace face, in the place of the name, in By DRep on the Impact tab and in Delegation history on the Overview; the ID is then not repeated under it. "No name provided" stays on the DRep's own profile and in the directory, where the ID is already beside it.

### 15.6 Checks, 19 November 2026

- Written with the guarded writer in three steps, each read back and equal to its build on every board with no broken component, shape, main-instance or link reference: 998 to 1083 (pages 12, 15, 16, 17: the Timeline side column, the key figures, the delegation entries, Delegating since), 1083 to 1202 (the whole file: the home icon in the header, the home page's live count, the voter page, the treasury cards, the info bubble) and 1202 to **1240** (pages 12, 15, 16: the treasury ring enlarged after its total touched the ring in Penpot's render). No component was added, removed or changed. The file has 15,970 component copies and 3,906 links with a destination. Another conversation was working on page 18 in the same file; each write was built on its latest generator and planned no change to its content.
- On the build written as 1202, whole file: containment, target size, overlap and contrast **541,697 checks, none failed** (contrast 113,415); text fit from the font files **105,605 texts, none failed**. Not repeated on the build written as 1240, which differs only in the size of the ring.
- Rendered by Penpot's own renderer at 1202: **31 boards** (Timeline at five sizes, themes and languages, its three new states, Impact and its open bubble, Profile and its open bubble, Delegators at four widths, Voter, Home, and a page 18 board for the header), 4,910 text blocks, none taller or wider than its box. The assistant looked at four: `Impact` and `Profile` at 1280 px light, the key figures on `Timeline` at 375 px light, and the header of `Proposals` at 1280 px light. The ring was not rendered again after it was enlarged.
- Not checked: Penpot's own validation in the editor and the offline structural audit; no independent design review, and Darlington has not seen the boards. All figures on the boards are invented sample data.

### 15.7 Decisions by Darlington, 21 November 2026: the participation window, voting power and live stake, and the change

Three answers on the profile's key figures. Each is given with the question put to him and his words. None changes a board except the label of 15.7.1, which the boards do not carry yet.

#### 15.7.1 Participation: since registration

Asked: the participation window is every action that closed while the DRep was registered, labelled "since registration"? Answer: **"Yes and scoped numbers to their since registration"**.

1. **The window.** A governance action is in the window when it closed (was ratified, dropped or expired) while the DRep was registered. An action that closed before the DRep registered is not in it, and neither is an action still open for voting.
2. **The label.** The figure says "since registration" wherever it is shown, so it is not read as the directory's six-epoch turnout.
3. **Every participation number on the profile uses this one window.** These are:

| Figure on the profile | Scoped to the window as |
| --- | --- |
| Actions eligible (the "46" of "41 of 46 actions") | The governance actions that closed while the DRep was registered |
| Votes cast, as counted for participation (the "41") | Of those actions, the ones the DRep voted on (Yes, No or Abstain). A vote on an action that is still open is not counted here until the action closes |
| Participation rate ("89%") | The second divided by the first |
| Actions not voted on (the difference, 5) | Actions in the window with no vote from the DRep |
| The Participation bar (section 15.2) | Filled to the same share |
| The window text beside the figure | "since registration" |
| The "Not available" form | No action closed while the DRep was registered: the figure is not available and is never shown as 0% |

4. **Not changed by this decision**, because each has its own stated window or rule:
   - **DRep turnout** on the directory (spec 05, section 3.1): the actions that closed in the last 6 epochs, measured by voting power, under its own label.
   - **Votes by epoch** and **Delegation changes** in Activity in numbers on the Timeline (spec 07, section 16.1): the last six epochs, as labelled. **Votes cast** and **Votes with a rationale** on the same card count all votes in the record; a DRep's record begins at registration, so they already are since registration, and they include votes on actions still open.
   - **Treasury withdrawals that passed** (section 15.4): enacted withdrawals that were open for voting while the DRep was registered, by the rule decided earlier on 21 November 2026.
   - **Voting power, live stake, delegators**, their shares and their changes (section 15.1): not participation figures.
5. **The Votes tab's summary uses the same window.** The Votes tab's voting record ("41 votes on 46 governance actions", with Yes, No, Abstain and Did not vote; spec 07, section 5) counts the same two things. Its summary sentence and its four counts take this window and count closed actions only, so they equal the profile's participation figures. The list below the summary still lists open actions the DRep can vote on; they are not in the count. Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"); it follows his "scoped numbers to their since registration" (section 16, row Q4).
6. **Registered is what counts, not "active"; a DRep that retired and registered again has one record.** Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): for the not-voted rows of the Votes tab (spec 07, section 5.1) and for this window, an action is one the DRep could have voted on when it was open for voting during a period in which the DRep was registered, whether or not the chain marks the DRep inactive, since an inactive DRep can still vote. A DRep that retired and registered again has one record covering every period it was registered. A governance action that was open only while it was retired is not a missed vote and is in no count. It follows his "scoped numbers to their since registration" (section 16, row Q5). This item was an open check until this decision.

#### 15.7.2 Voting power and live stake

Asked: voting power is stake counted at the last epoch boundary; live stake is stake delegated now; a builder confirms the API matches? Answer: **"Yes, this is correct"**.

| Figure | Definition (decided) |
| --- | --- |
| Voting power | The stake delegated to the DRep as counted at the last epoch boundary |
| Live stake | The stake delegated to the DRep now |

These are the one-line definitions shown with the two figures on the profile and, for the same columns, in the directory (spec 05). **(check: builder)** that the API's fields hold these two things; if either does not, the field is corrected or the page does not show the definition until it does.

#### 15.7.3 The change is relative to the DRep's own previous value

Asked: the change figure is relative to the DRep's own previous value? Answer: **"Yes"**. Section 15.1, item 2 is decided as written: the change of voting power, live stake and delegators is the figure's own change since the previous epoch boundary, as a percentage of its previous value. It is not the change of the DRep's share of the total. The cases of a zero or missing previous value are in section 15.1, item 4.

## 16. Decisions, 21 November 2026: limits, old drafts, the picture, automatic options and the metadata check

Five questions put to Darlington on 21 November 2026, each with his answer in his own words. Each is **DECIDED**. Sections 1 to 15 are unchanged except where they now point here (sections 3, 6.1, 6.2, 7 and 12). Nothing here is built, and nothing here is drawn except where a board is named.

| # | Question | Darlington | Status | Rule |
| --- | --- | --- | --- | --- |
| 17 | Image and field limits: JPG or PNG up to 5 MB; text and link lengths taken from what CIP-119 and GovTool accept? | "Yes" | **DECIDED** | 16.1; [UI Build 7.2](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/302) |
| 18 | Old drafts: discard unpublished drafts from before 2.0, since they can't be tied to an account? | "Yes" | **DECIDED** | 16.2; [UI Build 7.10](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/310) |
| 19 | Picture when self-hosting: 1694.io uploads it to IPFS in both cases, and says so before it happens? | "Yes" | **DECIDED** | 16.3; [UI Build 7.15](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/315) |
| 20 | Automatic options: Profile and Delegators tabs only? | "Profile and Delegators and timeline since it shows the delegation history" | **DECIDED** | 16.4; [UI Build 7.6](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/306) |
| 21 | Metadata check route: requires sign-in? | "yes" | **DECIDED** | 16.5; [UI Build 7.1](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/301) |

Five points these sections left as checks for him were closed by Q under Darlington's delegation on 21 November 2026. He wrote: "Please make all decisions going forward and close all loops on your own". These rows are Q's decisions under that delegation, not his words.

| # | Point | Decided | Rule |
| --- | --- | --- | --- |
| Q1 | The wording of the notice before a new picture is uploaded | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): accepted as proposed, "1694.io will upload your new picture to IPFS when you continue. It will be public, and it may stay retrievable after you change it." | 16.3, item 2 |
| Q2 | The last line of an automatic option's Timeline | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): "Start of the record. The first delegation to this option was in epoch <N>." | 16.4, item 6 |
| Q3 | The Votes or Notes address for an automatic option | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): it redirects to the option's Profile tab | 16.4, item 7 |
| Q4 | Whether the Votes tab's summary takes the since-registration window | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): yes, closed actions only, so it equals the profile's participation figures; open actions stay in the list and out of the count. Follows his "scoped numbers to their since registration" | 15.7.1, item 5; spec 07, section 5 |
| Q5 | How "active" is decided for the not-voted rows of the Votes tab, and how a DRep that retired and registered again is treated | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): what counts is being registered, not "active". A DRep that retired and registered again has one record covering every period it was registered; a governance action that was open only while it was retired is not a missed vote | 15.7.1, item 6; spec 07, section 5.1 |

### 16.1 Limits for the picture, the text and the links

The picture is **JPG or PNG, up to 5 MB**. The text and link lengths are those CIP-119 and GovTool accept, read on 21 November 2026 from their published sources:

- CIP-119: [the standard's text](https://github.com/cardano-foundation/CIPs/blob/c45413f9a292faceca8e4595f7183af97db06480/CIP-0119/README.md?plain=1#L66-L141).
- GovTool: [the DRep form's field rules](https://github.com/IntersectMBO/govtool/blob/24bee4c9bd3216dde31ac1272ad03b182a4b073b/govtool/frontend/src/consts/dRepActions/fields.ts#L10-L82), [the number of links](https://github.com/IntersectMBO/govtool/blob/24bee4c9bd3216dde31ac1272ad03b182a4b073b/govtool/frontend/src/components/molecules/DRepDataForm.tsx#L19) and [the length of the address the file is stored at](https://github.com/IntersectMBO/govtool/blob/24bee4c9bd3216dde31ac1272ad03b182a4b073b/govtool/frontend/src/utils/isValidFormat.ts#L31-L40).
- The ledger, for the anchor only: [`url = text .size (0 .. 128)`](https://github.com/IntersectMBO/cardano-ledger/blob/9ef91412eec246062fa811513bc7e3f5d472c0fb/eras/conway/impl/cddl/data/conway.cddl#L496).

| Field | CIP-119 states | GovTool's form accepts | Limit for 1694.io |
| --- | --- | --- | --- |
| Name (`givenName`) | Compulsory. "Limited to 80 characters" | Required, at most 80 characters | Required, **80 characters** |
| Objectives | "a maximum of 1000 characters" | At most 1000 characters | **1000 characters** |
| Motivations | "a maximum of 1000 characters" | At most 1000 characters | **1000 characters** |
| Qualifications | "a maximum of 1000 characters" | At most 1000 characters | **1000 characters** |
| Picture (`image`) | A base64 image or the address of an image with its SHA-256 hash. No file type and no size is stated | An address or base64 text, checked by pattern. GovTool takes no file, so it has no file size limit | **JPG or PNG, up to 5 MB** (Darlington's decision; a limit on the file 1694.io takes, since neither source states one) |
| Link label | Should not be blank. No length is stated | At most 80 characters | **80 characters** |
| Link address (`uri`) | Exactly one for each link. No length is stated | Checked by pattern only. No length limit | **Builder proposal (#302): 2,048 UTF-16 code units; absolute HTTPS or IPFS URL without credentials** |
| Number of links | No limit is stated | 7 of each kind of reference (Link, Identity) | **7** in the Links list. If Identity links become a list of their own, 7 there too |
| Payment address | A Bech32 payment address for the same network. No length is stated | A valid receiving address (or an ADA Handle). No length limit | Form and network are checked (section 6.1); no length limit is needed beyond a valid address |
| Email | Not a CIP-119 property | Not in GovTool's form | **Builder proposal (#302): 254 UTF-16 code units; optional, valid email when present** |
| Bio and other extra fields kept through the JSON-LD editor | Not CIP-119 properties | Not in GovTool's form | **Builder proposal (#302): bio 1,000 UTF-16 code units; other extensions retained within the document cap** |
| Address of a self-hosted metadata file (the anchor) | Not stated in CIP-119 | At most 128 bytes | **128 bytes**, which is also the most the ledger accepts for an anchor |
| Size of the whole metadata file | No limit is stated | No limit is stated | **Builder proposal (#302): 1 MiB (1,048,576 UTF-8 bytes) of compact JSON** |

1. The server is the boundary: it enforces every limit above, and the Edit page reads the same values so both say the same thing (UI Build 7.2). The client checks are for the person's convenience (UI Build 7.11).
2. A value marked "(check: builder)" has no number in either source. The builder proposes one in the build merge request and records it here; until then that field is not held to an invented number.
3. GovTool counts a length the way the browser's form does. **(check: builder)** that 1694.io counts the same way on the client and on the server, so a statement of 1000 characters in any script is accepted by both or refused by both.
4. A published profile that is already over a limit stays readable. The limits apply to what is saved and published from now on; the Edit page reports the field that is over and does not shorten it silently.
5. Limits are not taken from how much text fits on a board.

#### Publication enforcement (#302)

The #302 implementation proposes the previously unspecified values above. These are operational product proposals for review, **not limits stated by CIP-119 or GovTool**. The agreed image budget is interpreted as decimal **5,000,000 bytes**, inclusive. The multer limit cuts off larger multipart files; the authenticated profile-image route checks PNG/JPEG signatures and pins with the detected MIME type, not the declared type. Existing pins and note attachments are unchanged.

`backend/src/common/profile-limits.ts` owns the values; public, read-only `GET /dreps/metadata/limits` returns them. New Profile, Edit Profile and their image picker read that policy. A failed policy request refuses the client operation and can be retried; there are no numeric fallback copies. Text is counted explicitly using JavaScript `.length` (UTF-16 code units), matching GovTool's react-hook-form `maxLength`, **not Zod's Unicode code-point max**. Emoji and CJK boundary tests protect client/server parity. No input is truncated or normalized. The validator checks without returning a reordered schema clone, preserving the compact bytes the owner hashed.

`POST /dreps/metadata/save` uses the existing Zod pipe, rejects with dotted field paths before pinning, and preserves the submitted compact JSON-LD document and extension fields. Known body text accepts plain strings and `@value` objects. Name is required and nonblank. References accept Other/Link and Identity, with seven in each kind (Other and Link share one list); labels are nonblank. Link and image addresses must use absolute `https://` or `ipfs://` URLs without credentials. Payment addresses, when present, must be receiving Bech32 addresses on `AUTH_NETWORK_ID` (0/1), falling back to the known Blockfrost network hostname; an unknown network refuses a supplied address. No arbitrary payment-address length cap is added. The pre-existing vote-rationale caller shares this route; its CIP-100 context and strict comment-only body remain accepted under the same total cap without a profile name. A rationale containing profile fields cannot use that exception. Unknown extensions are constrained by the total document cap rather than invented per-property limits; no remote JSON-LD context is resolved by this validation.

The compact, UTF-8 document cap is shared with #301's fetch cap. The anchor URL limit remains 128 UTF-8 bytes on the validation request; URL safety and exact-byte hashing remain #301's responsibility. UI redesign, link-list convenience validation and error-summary presentation remain #311; no historical metadata is changed. Runtime request-body parsing still has its existing global ceiling, with the smaller metadata cap applied before pinning.

#### Proposed fetch budget (#301)

Proposed by the builder on **28 November 2026**, coordinated with the #302 publication proposal above. The validation implementation proposes a **1 MiB (1,048,576 bytes)** operational response cap, a **10 second** total fetch deadline (DNS, redirects and body included), and at most **3 redirects**. The anchor URL stays at **128 UTF-8 bytes**. Constants live in `backend/src/common/metadata-limits.ts` so #302 can use the same file-size and URL limits; these are not presented as CIP-119 or GovTool limits. The publication cap now reads the same constant in #302.

Validation checks the fetched bytes before interpreting JSON. Whitespace changes are hash changes. It checks the local document envelope and known body-value types without resolving JSON-LD contexts; profile field constraints and extension policy belong to #302. Only a successful exact-byte match returns `valid: true`, with no fetched document in the response. Named failure statuses are `INVALID_HASH`, `URL_NOT_FOUND`, `INCORRECT_FORMAT`, `URL_NOT_ALLOWED` and `FILE_TOO_LARGE`. Success omits `status` to preserve the existing modal contract.

The route uses the existing authenticated session and a Redis-backed fixed window of **10 attempts per account per 60 seconds**, shared across backend replicas. Missing sessions receive 401 before fetching, excess requests receive 429 with Retry-After set to the seconds left in the current window, and unavailable rate-limit storage receives 503. Because validation hashes the hosted bytes exactly, the owner download now saves the same compact JSON the anchor hash is computed over, so a downloaded file validates when it is hosted unchanged; the rest of the owner workflow remains with #315. A live Preview owner/download comparison is still required before release.

### 16.2 Drafts from before 2.0

Unpublished drafts saved by the site before 2.0 are **discarded, not migrated**. They are kept under fixed names that carry no account, DRep or network (section 2, "Local draft"), so there is no safe way to say whose they are.

1. On the first load after the release the old draft entries are removed, once, with no prompt. Nothing published is touched: the on-chain anchor and the hosted metadata file are as they were.
2. The person is not told that a draft was restored, because none is. The Edit page opens from the published metadata.
3. This is about drafts from before 2.0 only. What happens to the draft of an account that has signed out, under the new store, is unchanged: it stays isolated from every other account, and whether it is kept for that account's return is still open under #238 (section 7; section 12).

### 16.3 The picture, when the file is self-hosted

**1694.io uploads a new picture to IPFS under both hosting choices, and says so before it happens.** The metadata names the picture by its address and its hash, so the picture has to be hosted before the file can be prepared. A self-hosting owner hosts the metadata file only; they are not asked for a picture address.

1. The notice is on Review and publish, with the hosting choice, whenever the draft holds a new picture. It is shown before the action that starts the upload: before the upload under Host on IPFS, and before the prepared file can be downloaded under Self host.
2. The wording, one line: "1694.io will upload your new picture to IPFS when you continue. It will be public, and it may stay retrievable after you change it." Accepted as proposed: decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own") (section 16, row Q1). The spec had no wording for this notice.
3. A picture that has not changed is not uploaded again, and the notice is not shown.
4. Save draft still uploads nothing (section 7). The picture is uploaded once, at this step; a retry reuses a picture that already uploaded.
5. If the picture cannot be uploaded, the image error state is shown and no file is prepared, under either choice.
6. The picture's limits are those of section 16.1.

Drawn at revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)): the notice is on `Review: new picture`, under Host on IPFS, and on `Review: new picture, self-hosted file`, under Self host, with the wording of item 2 character for character, on all 14 boards (section 16.6). The notice is on those two families only; the `Review and publish` boards were not changed.

### 16.4 Automatic options: three tabs, and what the Timeline shows

The profile of an automatic option (Always abstain, Always no confidence) has **three tabs: Profile, Delegators and Timeline**. It has no Votes tab and no Notes tab.

| Tab | A DRep | An automatic option |
| --- | --- | --- |
| Profile | Shown | Shown, as on board `Profile: automatic option` |
| Timeline | Shown | **Shown: the delegation history only** |
| Votes | Shown | Not shown |
| Delegators | Shown | Shown |
| Notes | Shown | Not shown |

1. The three are links in the frame's own order, Profile · Timeline · Delegators, and the section selector below 768 px has the same three entries. The option's name is the `h1` on all three.
2. **What the Timeline shows.** The delegation entries of [spec 07, section 16.2](07-activity-and-governance.md#162-delegation-entries), with the option in the place of the DRep:

| Shown | As |
| --- | --- |
| A wallet starts delegating to the option | "New delegator", its stake with +, and "Came from *name*" (a DRep's name or abbreviated ID, or the other automatic option) or "First delegation" |
| A wallet stops delegating to the option | "Delegator left", its stake with −, and "Moved to *name*" by the same rule, or "Stopped delegating" |
| A delegator's stake grew or shrank | "Delegated stake increased" or "Delegated stake decreased", the change with its sign and "Now ₳ …", for a change that passes the threshold of spec 07, section 16.2, item 4 |
| Several delegation changes in a day | The bundle, with its counts and "Show all" |
| Around the entries | The source line; epoch groups, newest first, with empty epochs collapsed; "Load older activity"; the side column with Reading this timeline and, in Activity in numbers, **Delegation changes** only |

3. **What it leaves out**, because none of it exists for an automatic option:

| Left out | Why |
| --- | --- |
| Vote entries and the compact reference card | Nobody casts a vote for an automatic option. Its stake is counted as Abstain or No confidence on every action, which is not an event |
| Note entries, and "Use as vote rationale" | An automatic option has no owner and writes nothing |
| Profile entries: registration, metadata update, claim | An automatic option is not registered, has no metadata and cannot be claimed |
| The Show chips (Votes, Delegations, Notes) | There is one kind of entry, so there is nothing to filter. "Nothing matches" cannot occur |
| In Activity in numbers: Votes cast, Votes by epoch, Votes with a rationale | There are no votes |
| The owner's band and controls | There is no owner |

4. Loading, no activity, could not load and stale data are the states of spec 07, section 10. The sentences that say "this DRep" name the option.
5. Spec 07, section 16.4, item 4 is unchanged: the voter page of an address on an automatic option shows neither Impact card.
6. The last line of the list. A DRep's reads "Start of the record. This DRep registered in epoch 507."; an automatic option was never registered, so its Timeline ends: "Start of the record. The first delegation to this option was in epoch <N>." Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own") (section 16, row Q2).
7. The address of the Votes or Notes tab for an automatic option, when someone types it or follows an old link, redirects to the option's Profile tab. Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own") (section 16, row Q3).
8. **(check: builder)** That the timeline API can supply delegations to and away from the two automatic options, with stake changes. Whether a delegation to an automatic option is recorded was not established when the backend was read ([UI Build 8.4](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/322)); the events themselves belong to [UI Build 8.3](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/321).

Drawn at revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)) for Always abstain: the frame with three tabs on `Profile: automatic option`, `Delegators: automatic option` and `Timeline: automatic option`, the section selector at 375 px with the same three entries on `Profile: automatic option, sections open`, and the last line of item 6 on `Timeline: automatic option, start of the record` (section 16.6). Always no confidence is not drawn.

### 16.5 The metadata check requires sign-in

The check that a self-hosted metadata file is reachable and matches (section 6.2, Self host) is made **only for a signed-in person**.

1. A request without a session is refused, and no address is fetched for it.
2. Both places that use the check are already signed-in owner flows: the hosting step of the profile update (UI Build 7.15) and the hosting step of a vote rationale, which reuses it (UI Build 8.16). Nothing signed out needs it.
3. If the session ends while the person is on Review and publish, the page follows the shared recovery of #238 (section 8, "Ownership/session/network blocked") and returns to Review with the address still filled in. It is not reported as "could not reach the URL", and Continue to signing stays disabled until a check has matched.

### 16.6 Drawn at revision 1693: the automatic option and the picture notice

Drawn under [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367) on 21 November 2026. File `1694.io 2.0`, id `567e025f-9099-812e-8008-f346ae1e37b3`, **revision 1693**, written with the guarded writer and read back. Page `15 Profiles` (id `db24d758-99a3-5fdc-b6ad-82a139451c84`) holds **242 boards in 64 families** (199 before): 43 added, none removed.

| Family | Boards | Sizes and themes | Id of the first board | In this pass |
| --- | --- | --- | --- | --- |
| `Profile: automatic option` | 8 | 1280 light, 375 light, 1280 dark, 768 light, 768 dark, 375 dark, 1536 light, 1536 dark | `1d2f52b2-24b1-54e7-923d-7619a9194557` | 3 changed (1280 light, 375 light, 1280 dark), 5 added |
| `Profile: automatic option, sections open` | 2 | 375 light, 375 dark | `64d15878-96ba-58fe-a54f-d49d0b25a4bf` | New |
| `Delegators: automatic option` | 8 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark, 1536 light, 1536 dark | `6db6acd9-4009-5aac-a7cb-fbdad5630102` | New |
| `Timeline: automatic option` | 8 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark, 1536 light, 1536 dark | `ca56ec21-9e9b-5591-b1b6-7f639cfa1aa8` | New |
| `Timeline: automatic option, start of the record` | 6 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark | `6529520c-b2a2-51fe-bb9d-7ab9d9611bd2` | New |
| `Review: new picture` | 7 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark, 1536 light | `efe3132c-88cf-580f-9c1c-898bd31ee998` | New |
| `Review: new picture, self-hosted file` | 7 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark, 1536 light | `287188dc-b2ab-5f93-813c-d6a05e03c8a9` | New |

The id is that of the family's first board; every board's id is in the read-back of revision 1693. The Timeline boards of an automatic option are on page 15 with the rest of its profile, not on page `16 Activity and governance`.

1. **Three tabs.** Every board of the automatic option carries Profile, Timeline and Delegators, in that order, and at 375 px the section selector holds the same three (section 16.4, item 1).
2. **The Timeline** shows delegation entries only: no Show chips, no vote, note or profile entry, and Delegation changes as the one figure of Activity in numbers (section 16.4, items 2 and 3). `Timeline: automatic option, start of the record` ends with "Start of the record. The first delegation to this option was in epoch 507." (item 6, with a sample epoch).
3. **The notice before a picture is uploaded** is on both Review families, with the wording of section 16.3, item 2.
4. **Also changed on this page by the same pass:** the voter page's `h1` is linked to `title-xl-mono` and went from weight 600 to 400; the info bubble's icon is 20 px; the header, footer and mobile menu are those of [spec 03](03-design-system-and-shell.md), section 4.2 (spec 03, section 11.2).

**Wording the pass wrote where no section gave one.** Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"); these are Q's decisions, not his words, and working copy like the rest of the boards:

| Where | As drawn |
| --- | --- |
| The source line of the option's Timeline | "From the on-chain record of delegations to Always abstain." |
| The one row of the Timeline's legend | "Delegations" |
| The picture's row under Check your changes, on the two Review families | "Profile image", "Previously: no image", "ada-lovelace.jpg", "JPG · 1.8 MB · not uploaded yet" |

**Not drawn, and open:**

- **Always no confidence** has no board; the three tabs and the Timeline are drawn for Always abstain only.
- **#406 corrected, revision 1933:** the automatic option source card no longer says "and votes"; an automatic option casts no votes. See [the #406 completion record](406-design-cleanup-completion.md).
- **#406 component repair, revision 1933:** the Metadata URL helper on the dark `Review: new picture, self-hosted file` boards is parented into its Field component.
- The states of section 16.4, item 4 (loading, no activity, could not load, stale data) are not drawn for the option's Timeline.
- The earlier pass left these source families English only; the scoped #406 drafts now address that gap. #406 has published 870 unreviewed language-draft boards (174 scoped #367 sources × five languages) at the existing source widths/themes on new review pages 20–24. Native rendering and changed-board text fit have passed after the revision-1933 footer correction; final whole-file checks and the native validator gate remain pending. These review boards intentionally have no prototype interactions; community language review remains open. See [the #406 completion record](406-design-cleanup-completion.md).
- No independent design review, and Darlington has not seen these boards.

**Checks.** The build as written passed the whole-file audits with no failure, and the writer verified the read-back against the build ([spec 03](03-design-system-and-shell.md), section 11.2). The checks on the read-back, Penpot's validator, the native renders and the two prototype clicks are in [spec 09](09-budget-proposals.md), section 19.4a: none failed, 1,221 of 1,221 new or changed boards rendered, and both clicks landed. The pass ended at revision 1736 after two further writes, which changed no board of this document (spec 09, section 19.2d).
