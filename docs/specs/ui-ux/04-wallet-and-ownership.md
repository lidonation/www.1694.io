# 04 — Wallet sign-in, ownership and account states

Design specification for [#238](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/238). Design only: nothing here changes application code. Where this document proposes behaviour the site does not have today, it says so, and section 11 lists every such point as a decision for implementation.

- Penpot file "1694.io 2.0", page `13 Wallet and account`, revision 362.
- Builds on [03 — design system and shell](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/36c597bb6f413f4ca6006d61f8223ea467233eb8/docs/specs/ui-ux/03-design-system-and-shell.md) and the [redesign brief](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/36c597bb6f413f4ca6006d61f8223ea467233eb8/docs/specs/ui-ux/01-redesign-brief.md) (decisions D3 and D8), both merged to `dev` in !527.
- Code baseline (historical): `dev` at `a7105a56850a`, read on 17 November 2026. No application-code revalidation in the docs-only #367 pass.
- Status: ready for documentation review; design approval pending. Darlington answered the five open points on 17 November 2026 (section 14); **Action: Darlington:** review the page as a whole. No independent design review yet.
- Amended on 19 November 2026, with [spec 07](07-activity-and-governance.md): site preferences (section 15), a Preferences entry in every account menu and a fifth, not-signed-in variant (section 10). Penpot revision 768. Sections 1 to 14 otherwise describe revision 362.
- Amended on 21 November 2026, design pass [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367): the seventh preference, Governance action view, is drawn in the Preferences dialog; "Sign out / switch wallet" and the signed-out wallet dropdown are drawn. Penpot revision **1693**. Section 15.11.

- Amended on 28 November 2026, verification pass [#287](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/287): section 14.1 records what fixture-backed browser tests and the source audit at `release/2.0.0` `b759cef9` do and do not verify. No design or decision changed; real-wallet, screen-reader, zoom and three-role permission acceptance remain open.
- Documentation review: 22 November 2026. Design-pass evidence checked against the revision-1736 read-back; existing application-code baselines below remain historical and were not revalidated by this docs-only pass. Design approval and the open checks remain pending.

## 1. What exists today

| Area | Today | Source |
| --- | --- | --- |
| Sign-in | One modal with two tabs, Browser Wallet and Login File. The wallet tab has a Connect Wallet button that opens a second modal listing wallets. A checkbox reads "Keep me logged in for two weeks." | [`UserLoginModal.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/components/organisms/UserLoginModal.tsx#L138-139), [`line 264`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/components/organisms/UserLoginModal.tsx#L264-264) |
| Wallet list | Lists only wallets that declare CIP-95. With none installed it shows "No wallets to Connect" and nothing else | [`WalletList.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/components/organisms/WalletList.tsx#L35-39), [`line 89`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/components/organisms/WalletList.tsx#L89-89) |
| Connect and sign | The wallet is enabled, its network is compared with the site's, then it signs a message with the stake key. A network mismatch is thrown as an error string | [`cardanoMeshProvider.ts`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/auth/providers/cardanoMeshProvider.ts#L46-53), [`signData`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/auth/providers/cardanoMeshProvider.ts#L176-176) |
| Login file | Sign in by uploading a login file, or create one in three steps: download a verification file, sign it with `cardano-signer` and upload the result, download the login file | [`LoginFileFlowModal.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/components/organisms/LoginFileFlowModal.tsx#L111-115), [`the command`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/components/organisms/LoginFileFlowModal.tsx#L96-102), [`loginViaFileProvider.ts`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/auth/providers/loginViaFileProvider.ts#L77-108) |
| Session | The access token is kept in local storage and reused on return. No response handler deals with an expired or rejected token | [`authService.ts`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/auth/authService.ts#L69-69), [`axiosInstance.ts`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/services/axiosInstance.ts#L30-43) |
| Ownership | A query checks whether the signed-in wallet controls a DRep ID; it exposes loading, error and the result. Claimed profiles are held in the shared context | [`useGetOwnership.ts`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/hooks/useGetOwnership.ts#L11-35), [`globalContext.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/context/globalContext.tsx#L394-394) |
| Not a DRep | A modal headed "Oops" says the wallet is not registered as a DRep, offers Proceed and Cancel, and links to GovTool | [`NotDRepErrorModal.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/components/organisms/NotDRepErrorModal.tsx#L40-80) |
| GovTool username | A modal asks for a username, validates it and saves it | [`GovtoolUserNameModal.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/components/organisms/GovtoolUserNameModal.tsx#L122-170) |
| GovTool token | A modal offers to save the GovTool sign-in so later actions need no signature | [`SaveJwtTokenModal.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/components/molecules/SaveJwtTokenModal.tsx#L54-92) |
| Delegation | A local transaction. There is no confirmation step, except a prompt when the DRep has retired. Progress and results are toasts: success, "Transaction confirmation timed out", or the error text | [`useDelegateToDRep.ts`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/hooks/useDelegateToDRep.ts#L76-113) |
| Signing a transaction | A modal offers signing with the connected wallet or uploading a transaction signed elsewhere, with a countdown | [`TxnModal.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/components/atoms/TxnModal.tsx#L191-224) |
| Unsaved work | Only the profile editing steps warn before the page is left | [`profile/layout.tsx`](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/a7105a56850a2800adeec053d9ff131344e76714/frontend/src/app/%5Blocale%5D/dreps/workflow/profile/layout.tsx#L71-74) |

## 2. Three kinds of step, always told apart

The ticket asks that connecting a wallet, proving ownership and acting on chain stay visibly distinct. Every modal that is one of the three carries a badge under its title, and the network label beside it:

| Step | Badge | What the person is told |
| --- | --- | --- |
| Connect | "Connection" (neutral) | The site can read addresses and ask for signatures. It cannot move ada |
| Prove the wallet is yours | "Signature · no fee" (info) | It is not a transaction and costs nothing |
| Act on chain | "Transaction · network fee" (warning) | What changes, what does not, and that the wallet shows the fee before signing |

A fourth badge, "Saved on GovTool" (info), marks the two steps whose result is stored by GovTool rather than 1694.io. The badge is a word with a mark, never colour alone.

## 3. Modal anatomy

- A raised card, 480 px wide from 768 px, centred over the scrim (`overlay-scrim` at 55%). Below 768 px it is the screen width less 16 px each side, and its buttons stack full width with the main action first.
- The title is the dialog's `h2`, in `title-sm`, and names the dialog; a dialog never adds an `h1` (spec 03, section 2.2.1; decided 20 November 2026). Then a 40 px close button, the badge row, the body, and the actions: one primary button and at most one text button.
- A modal that needs an answer (Session ended, Signed out: account changed, Unsaved changes) has no close button. Escape and the scrim do nothing there.
- Waiting on the wallet is the pending button "Waiting for wallet…" beside Cancel. Cancel always says what it leaves unchanged on the next screen.
- Focus moves to the modal's title on open, stays inside it, and returns to the control that opened it on close. Changes of state inside an open modal (waiting, declined, failed) are announced. These are requirements for the build; Penpot cannot show them.
- The modals are compositions of library parts (Button, Badge, Network label, Alert, Field, Icon button). No new library component was needed. Three small patterns are new and are candidates for the library when they are built: the row button used for wallets and signing methods, the three-step bar of the login file flow, and the progress list of a submitted transaction.

### 3.1 At 1536 px

Decided by Darlington on 19 November 2026: the large-desktop tier of 1536 px applies to every page (spec 03, section 2.4).

**What the width is for on this page: nothing. A dialog does not grow.** It keeps its width (480 px; Preferences 560 px, section 15) and stays centred; the scrim covers the wider viewport. A 480 px dialog already sets its text at about 60 to 75 characters a line, and a wider one would only lengthen the lines and move the buttons away from the text.

| Part | Rule at 1536 px | Board at 1536 px, light |
| --- | --- | --- |
| Sign in, both tabs | 480 px, centred | [`Sign in: choose a wallet — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=7c27a93d-babd-5bb7-9874-eae83a13726c&board-id=2e5c5241-6e07-5605-a469-4870fdf84744) (also [`Sign in: choose a wallet — 1536 — dark`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=7c27a93d-babd-5bb7-9874-eae83a13726c&board-id=b84e20d2-56e1-56b7-9523-5dc81cfd40c0)), [`Login file: sign in — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=7c27a93d-babd-5bb7-9874-eae83a13726c&board-id=0fb0e253-dfae-5779-a95e-1f34424fe957), [`Login file: create, step 1 — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=7c27a93d-babd-5bb7-9874-eae83a13726c&board-id=9eeba434-e943-52a8-8f5f-699bc559e83b) |
| Session ended, Signed out: account changed, Unsaved changes | 480 px, centred, no close button, as before | [`Session ended — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=7c27a93d-babd-5bb7-9874-eae83a13726c&board-id=7c3be276-a1c0-5880-be72-09f14b665dfe), [`Signed out: account changed — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=7c27a93d-babd-5bb7-9874-eae83a13726c&board-id=fa0fa24c-a60f-541d-b07a-92ba84b276c8), [`Unsaved changes — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=7c27a93d-babd-5bb7-9874-eae83a13726c&board-id=9a287a35-d63c-5d1e-b9a9-40f3c444f072) |
| Not registered as a DRep, GovTool username, GovTool sign-in | 480 px, centred | [`Not registered as a DRep — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=7c27a93d-babd-5bb7-9874-eae83a13726c&board-id=cc3fb366-2e95-56fa-a60f-db25c09b8d90), [`GovTool username — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=7c27a93d-babd-5bb7-9874-eae83a13726c&board-id=642d235f-bde5-5d66-88cd-e8392ef54f59), [`GovTool sign-in: keep — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=7c27a93d-babd-5bb7-9874-eae83a13726c&board-id=2f9d17b7-fb0e-5f01-9f38-3a8e88445cff) |
| Delegation | 480 px, centred, for every step | [`Delegate: confirm — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=7c27a93d-babd-5bb7-9874-eae83a13726c&board-id=07f3d73a-a758-5450-b8c3-caaa3ec6464d) |
| Preferences | 560 px, centred | [`Preferences — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=7c27a93d-babd-5bb7-9874-eae83a13726c&board-id=3d146a67-40be-5f64-bd35-745a535a8a33) |
| Signed-in notice | The notice keeps its 560 px and sits at the 48 px margin, under the header | [`Signed in: notice — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=7c27a93d-babd-5bb7-9874-eae83a13726c&board-id=b8ce8ede-cd8a-5887-bb60-2c345ae89868) |
| Account menu | The dropdown keeps its width and stays anchored to the wallet button, whose right edge is at the 48 px margin. Not redrawn | |
| Ownership band | Inside the profile frame, as at 1280 px (spec 06). Not redrawn here | |
| Who can do what | A reference table, not a screen. Not redrawn | |

Every other state of each dialog is the same card with other content, so it is not drawn at 1536 px. The three sheets (`Account menu`, `Ownership states`, `Permissions`) are specification sheets and have no 1536 px board.

Checks for these boards are in spec 03, section 11.1 (revision 880).

## 4. Sign in with a browser wallet

Flow "Sign in with a browser wallet" in View mode.

| State | Board family | What is drawn |
| --- | --- | --- |
| Choose a wallet | `Sign in: choose a wallet` | Tabs Browser wallet and Login file. One sentence on what will happen. The detected wallets as rows, in one modal rather than two. "This site shows" with the network label. The keep-me-signed-in checkbox. A caption that only CIP-95 wallets are listed |
| No wallet | `Sign in: no wallet found` | "No governance wallet found in this browser", what CIP-95 is in one clause, Reload page and Use a login file |
| Connecting | `Sign in: connecting` | Connection badge, what connecting allows, Waiting for wallet… and Cancel |
| Signature requested | `Sign in: signature requested` | Signature badge, that it is not a transaction, the stake address being signed in, Waiting for wallet… and Cancel |
| Declined | `Sign in: signature declined` | Warning: nothing was sent. What signing in is needed for. Try again, Choose another wallet |
| Failed | `Sign in: failed` | Danger: the signature could not be checked, and that the fault is ours or the connection's. Try again, Cancel |
| Wrong network | `Sign in: wrong network` | Warning naming the wallet and its network, both network labels side by side, Try again, Cancel |
| Signed in | `Signed in: notice` | The modal closes. A success alert names the address and network. The person is back where they were |

## 5. Sign in with a login file

Flow "Sign in with a login file" in View mode. The create steps keep the three existing steps and the existing command.

| State | Board family | What is drawn |
| --- | --- | --- |
| Login file tab | `Login file: sign in` | What a login file is for. "I have a login file": Choose login file, and Sign in with file disabled until one is chosen. "I do not have one yet": Create a login file |
| File chosen | `Login file: file chosen` | The file name beside the button; Sign in with file enabled |
| Invalid file | `Login file: invalid file` | Danger alert: what a valid file is, and to create a new one if it has expired |
| Create, step 1 | `Login file: create, step 1` | Step 1 of 3. What will be signed and that keys stay on the person's machine. Link to cardano-signer (external). Download verification file, Cancel |
| Create, step 2 | `Login file: create, step 2`, `… file chosen`, `… error` | Step 2 of 3. The command in a code block with Copy command. Choose signed file. Check signed file, disabled until a file is chosen. The error names the file expected |
| Create, step 3 | `Login file: create, step 3` | Step 3 of 3. Success alert naming the stake address. A warning in plain words that anyone holding the file can sign in. Download login file and sign in |

## 6. Session and interrupted work

| State | Board family | What is drawn |
| --- | --- | --- |
| Session ended | `Session ended` | "Your session has ended", that what was being written is kept on this device, Sign in again and Not now |
| Account changed in the wallet | `Signed out: account changed` | "You have been signed out", an information alert naming the address that was signed in and why the site signs out, that nothing was sent, Sign in and Not now |
| Unsaved changes | `Unsaved changes` | "Leave without saving?", what is lost, Keep editing (primary) and Leave without saving |

Rules:

- After signing in from any of these, the person returns to the page and control they came from, with their draft intact.
- Signing in is offered at the moment it is needed (Delegate, Claim profile, Write a note), and the interrupted action continues after it. It is never a detour through the home page.
- A draft note or a half-filled profile step survives an ended session, a wrong-network error and a declined signature.
- When the account changes in the wallet while someone is signed in, they are signed out at once and told why (decided by Darlington, 17 November 2026). Whether a draft is kept for the previous account is for implementation to settle; the board makes no promise about it.

## 7. Ownership

The band is drawn in its six states on the `Ownership states` boards. It is the contract that profiles ([#240](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/240)) and notes ([#242](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/242)) use; where the band sits on those pages is theirs to decide.

| State | Condition | What is shown | Owner actions |
| --- | --- | --- | --- |
| Visitor | Not signed in | "Is this your profile?" and Sign in | None |
| Checking | Signed in, ownership query loading | "Checking whether your wallet controls this DRep ID…" and placeholders | None yet |
| Not the owner | Signed in, the wallet does not control this DRep ID | Says so, names the signed-in address, and how to switch account. Reading is unaffected | None |
| Owner, not claimed | The wallet controls the DRep ID, no claimed profile | "Your DRep ID" badge, "This profile is yours to claim", Claim profile | Claim |
| Owner, claimed | The wallet controls the DRep ID, profile claimed | "You manage this profile", Edit profile and Write a note | Edit, write, delete |
| Unavailable | The ownership query failed | Warning: editing is off until it can be checked, reading is not affected, Try again | None |

Owner actions are never shown on a guess. While the state is Checking or Unavailable they are absent, not disabled.

`Not registered as a DRep` replaces the "Oops" modal: it says what was looked for and on which network, that the person may continue but cannot publish until registered, and that registration is on GovTool (external link). Continue and Cancel keep today's behaviour.

## 8. Who can do what

Drawn on the `Permissions` boards as a table from 768 px and as a list per action below.

| Action | Visitor | Signed in, not the owner | Signed in, owner of the profile |
| --- | --- | --- | --- |
| Browse DReps, profiles, timelines and votes | Yes | Yes | Yes |
| Read notes shared with everyone | Yes | Yes | Yes |
| Read notes shared with delegators only | No | Yes, if you delegate to this DRep | Yes |
| Delegate to a DRep | Sign in first | Yes, a transaction | Yes, a transaction |
| See your own voter page | Sign in first | Yes | Yes |
| Get notifications | Sign in first | Yes | Yes |
| React to or comment on a note | Sign in first | Yes | Yes |
| Comment or vote in a GovTool poll | Sign in first | Yes, with a GovTool username | Yes, with a GovTool username |
| Claim this profile | Sign in first | No: the wallet does not control this DRep ID | Yes |
| Edit profile details | No | No | Yes, ends in a transaction |
| Write, edit or delete a note | No | No | Yes |

The rows for notes follow the visibility options named in the brief (everyone, delegators, myself). The rows for reactions, comments and notifications were written from the brief and the component names, not traced through the backend; check them against the API before they are built.

## 9. Delegation

Flow "Delegate to a DRep" in View mode. Delegation stays a transaction on 1694.io (decision D3).

| State | Board family | What is drawn |
| --- | --- | --- |
| Confirm | `Delegate: confirm` | Title as a question naming the DRep. Transaction badge and network. What changes and what does not. The full DRep ID. Currently delegated to. That the wallet shows the fee. Continue in wallet, Cancel |
| Replacing | `Delegate: replacing a DRep` | As above, naming the DRep being replaced and its ID. Drawn on Preview to show the network label's second form |
| With deposit | `Delegate: with stake key deposit` | An information alert: a refundable deposit is added because the stake key is not registered yet. The amount is a sample; the real one comes from the protocol parameters |
| Retired DRep | `Delegate: retired DRep` | Warning that a retired DRep does not vote. Choose another DRep (primary), Delegate anyway |
| Choose how to sign | `Delegate: choose how to sign` | For someone signed in with a login file: sign with a browser wallet, or download, sign offline and upload. The time left before the transaction expires |
| Upload signed transaction | `Delegate: upload signed transaction` | Choose the signed file, the time left, Submit signed transaction, Back |
| Waiting for wallet | `Delegate: waiting for wallet` | The same summary with Waiting for wallet… and Cancel |
| Declined | `Delegate: declined` | Warning: nothing was sent, and who the person still delegates to. Try again, Close |
| Submitted | `Delegate: submitted` | Three steps: signed, sent, waiting for confirmation. That the window can be closed. The transaction hash and View transaction (external). Close |
| Confirmed | `Delegate: confirmed` | "You now delegate to …", success alert, that pages may take a few minutes to show it. View their timeline, Close |
| Failed | `Delegate: failed` | Danger: the network did not accept it, nothing changed, the reason given. Try again, Close |
| Not confirmed in time | `Delegate: not confirmed in time` | Warning: it may still go through, check before trying again so it is not sent twice. The hash, View transaction, Check again, Close |

The same states serve every other transaction on the site (claiming and editing a profile, #240); only the summary changes.

## 10. GovTool steps and the account menu

| State | Board family | What is drawn |
| --- | --- | --- |
| Username | `GovTool username` and `: invalid`, `: saving`, `: failed` | "Saved on GovTool" badge. Why a username is needed and that it is public. The field with its rule under it. Save username, Not now. Invalid input disables Save and says what is allowed |
| Keep the sign-in | `GovTool sign-in: keep`, `: saving`, `: failed` | What is kept and why. "Yes, keep me signed in" and "No, ask me each time" |

The account menu opens from the wallet button in the header and replaces the owner side bar (decision D8). Five variants on the `Account menu` boards; the fifth and the Preferences row were added on 19 November 2026 (section 15):

| Variant | Contents |
| --- | --- |
| Signed in, no DRep | Address, "Connected with" the wallet, network label; My voter page, Claim a DRep profile; Sign out / switch wallet |
| DRep owner | The same head; My DRep profile, Edit profile, Write a note, My voter page; Sign out / switch wallet |
| Several profiles | A "Your profiles" list with the current one checked, long names truncated; then the owner entries for the current profile |
| Signed in with a login file | "Signed in with a login file" in place of the wallet name; the last row reads **Sign out**, since there is no wallet to switch (below) |
| Not signed in | "No wallet connected", the network label, one Connect wallet button, and Preferences. **Decided by Darlington, 21 November 2026** ("One connect button"; and of the Preferences row, "as drawn"): section 15.1 and spec 03, section 4.3 |

Every signed-in variant has a **Preferences** row in its own group between the account entries and the last row: Sign out / switch wallet, or Sign out for a session signed in with a login file.

"Sign out" replaced "Disconnect" everywhere because it also applies to a login file (decided by Darlington, 17 November 2026). The wallet dropdown and mobile menu on the shell boards of #237 were changed to match in revision 362.

**The last row reads "Sign out / switch wallet" (decided by Darlington, 21 November 2026):** "One connect button, signout should in the in the connected wallet / user preference dropdown, Should say signout/switch wallet." The label is exactly **Sign out / switch wallet**, in every variant signed in with a wallet and in the mobile menu, and it replaces "Sign out" there. **A session signed in with a login file ends its menu with "Sign out"**, in the account menu and in the mobile menu, since there is no wallet to switch: decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"); section 11, row 11. His answer was given for the connected wallet and named no login file. "Disconnect" stays unused. What the row does is unchanged: it ends the session and returns the person to the signed-out state, where the wallet button's dropdown holds one Connect wallet button ([spec 03](03-design-system-and-shell.md), section 4.3); connecting from there with another wallet is how a wallet is switched. This document has no separate switch-wallet flow and this decision does not add one. Two neighbouring rules stay as they are: a change of account inside the wallet signs the person out and says why (section 6), and choosing another profile in "Your profiles" changes the profile, not the session. Drawn at revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)): the three wallet variants on all 16 `Account menu` boards, the translated ones included, and the connected wallet dropdown and the signed-in mobile menu on the shell boards of page `07 Shell` end with "Sign out / switch wallet"; the login-file variant keeps "Sign out" (section 15.11; [spec 03](03-design-system-and-shell.md), section 4.3, for the widths measured in German and Swahili).

## 11. Decisions for implementation

Each is a change from today's behaviour that this design assumes. None is made by this ticket.

| # | Proposed | Today |
| --- | --- | --- |
| 1 | The wallet list is part of the sign-in modal | A second modal |
| 2 | Wrong network, declined and failed are separate states with their own recovery | One error alert with the thrown text |
| 3 | An empty wallet list offers a way forward | "No wallets to Connect" |
| 4 | An ended session is detected and asks the person to sign in again without losing their work | Not handled |
| 5 | Notes warn before unsaved changes are lost | Only the profile steps do |
| 6 | Every delegation has a confirmation step, and its progress and result are shown in the dialog | No confirmation unless the DRep has retired; toasts |
| 7 | The stake key deposit is stated before signing | Not stated |
| 8 | The ownership band has checking and unavailable states | The hook exposes them; no agreed presentation |
| 9 | The account menu carries the owner's entry points | Owner side bar with dead links |
| 10 | A change of account in the wallet signs the person out and says why | Not handled |

The existing signature-logic ticket [#14](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/14) is the technical reference for 1, 2 and 4.

## 12. Coverage and exceptions

208 boards on page `13 Wallet and account` when this section was written; 237 at revision 880, with the 16 Preferences boards of section 15 and the 13 boards at 1536 px of section 3.1.

| What | Boards |
| --- | --- |
| 38 modal states, each at 1280 px light, 375 px light and 1280 px dark | 114 |
| The five default states (choose a wallet, delegation confirm, delegation submitted, session ended, unsaved changes) also at 768 px light and 375 px dark | 10 |
| Those five in German, Swahili, Vietnamese, Japanese and Chinese at 1280 and 375 px light, and in Japanese at 1280 px dark | 55 |
| Signed-in notice at 1280 and 375 px light and 1280 px dark | 3 |
| Account menu: five English boards, ten language boards, one Chinese dark | 16 |
| Ownership states: 1280, 768 and 375 px light, 1280 and 375 px dark | 5 |
| Permissions: the same five | 5 |

Exceptions to the brief's coverage rules, accepted by Darlington on 17 November 2026:

- 768 px is drawn for five default states and the three sheets only. The modal is the same 480 px card at 768 and 1280 px, so the other states would be identical.
- 375 px dark is drawn for the same five default states and the three sheets.
- Six languages are drawn for five modals (choose a wallet, delegation confirm, delegation submitted, session ended, unsaved changes) and the account menu. The signed-out notice for a changed account, the login file steps, the GovTool steps, the ownership band, the permissions table and all error states are English only.
- All translated strings are drafts by the assistant and have not been read by a native speaker.
- The page behind a modal is not drawn; each board shows the modal over the scrim.

## 13. Penpot source

| What | Where |
| --- | --- |
| Page `13 Wallet and account` | `7c27a93d-babd-5bb7-9874-eae83a13726c` |
| Flows | "Sign in with a browser wallet", "Sign in with a login file", "Delegate to a DRep"; open the file in View mode |
| Board names | `<state> — <width> — <theme>` with a language suffix on the translated boards |

The prototype links join the 1280 px light boards of this page. 51 click targets. Not every error board can be reached by clicking: a control has one destination, so each recovery state is reached from one place and the rest are opened from the board list.

## 14. What has and has not been checked

Checked on 17 November 2026. The full set of checks ran on Penpot revision 318. Revision 362 added the three `Signed out: account changed` boards and changed "Disconnect" to "Sign out" on the shell boards; what was re-run for it is said in each row.

| Check | Result |
| --- | --- |
| Boards rendered by Penpot's own renderer | At revision 318, all 205 boards then on this page; the assistant looked at about twenty of them closely, in both themes and three of the languages, and not every board was read. At revision 362, the three new boards and the two shell boards were rendered and the new boards looked at |
| Structure | Penpot's own file validation reports no errors at revision 362. The structural audit passed at revision 318 and was not re-run |
| Containment, target size, overlap and contrast | Pass for the whole file on the build written as revision 362: 77,899 checks, none failed, of which 15,339 are contrast samples |
| Text fits its box | Pass from the font files for the whole file (14,025 texts) on the build written as revision 362. Measured in Penpot's render at revision 318 only: no text taller or wider than its box |
| Library | At revision 318: 771 component copies on this page; no broken colour, text-style or component reference; 99% of fills and strokes are library colours and 97% of text is a library text style. Not re-run |
| Prototype | At revision 318, 18 click targets across the three flows were clicked in Penpot's viewer and all landed on the right board. The other 33, including the new Sign in link, were checked by structure only (the destination exists) |
| Wording | At revision 362 no text on any page reads "Disconnect", apart from the archived logo page, which was not searched |

Not checked, or not possible in Penpot:

- No independent design review of this page.
- No native-speaker review of the translated strings.
- Focus order, focus return, announcements and Escape behaviour are written as requirements in section 3 and cannot be executed in a design file.
- The sign-in and delegation copy describes what the wallet and the chain do. It was written from the code paths in section 1 and has not been tried against a real wallet on Preview.
- The permission rows for reactions, comments and notifications were not traced through the backend (section 8).

Decisions by Darlington, 17 November 2026:

1. The coverage exceptions in section 12 are accepted.
2. "Sign out", not "Disconnect" (section 10). Since 21 November 2026 the row reads "Sign out / switch wallet" (row 6 below), and "Sign out" for a session signed in with a login file (row 11 below).
3. The keep-me-signed-in period is two weeks. The code beside the checkbox also names 24 hours; that is for implementation to reconcile.
4. A change of account in the wallet while signed in signs the person out (section 6).
5. A signed-in person who owns no DRep sees "Claim a DRep profile" in the account menu, as drawn.

Decisions by Darlington, 21 November 2026:

| # | Asked | His answer | Written in |
| --- | --- | --- | --- |
| 6 | Whether the signed-out wallet dropdown holds one "Connect wallet" button and the network label | "One connect button, signout should in the in the connected wallet / user preference dropdown, Should say signout/switch wallet." | Section 10: the last row of the account menu reads "Sign out / switch wallet"; the signed-out dropdown has one Connect wallet button (spec 03, section 4.3) |
| 7 | How someone who is not signed in reaches Preferences: the dropdown row as drawn, with no footer link yet | "as drawn" | Section 15.1 |
| 8 | Language: no cookie, the language picked in the browser after load | "Yes, no cookie, browser default or url path" | Sections 15.3 and 15.4 |
| 9 | The defaults: full ada amounts, date, UTC | "Defaults it is" | Section 15.2 |
| 10 | AdaStat as the third explorer, and whether "keep adalink" meant AdaStat | "AdaStat, adalink was a typo" | Sections 15.2 and 15.5; spec 07, section 8, rule 6 |

Decisions by Q under Darlington's delegation, 21 November 2026. He wrote: "Please make all decisions going forward and close all loops on your own". These rows are Q's decisions under that delegation, not his words.

| # | Point | Decided | Written in |
| --- | --- | --- | --- |
| 11 | The last row of the menu for a session signed in with a login file | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): a session signed in with a wallet ends its menu with "Sign out / switch wallet" (his words, row 6); a session signed in with a login file ends with "Sign out", since there is no wallet to switch | Section 10; spec 03, section 4.3 |
| 12 | The order in which the language is chosen | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): the URL path, then the stored choice, then the browser's default when it is a supported language, then English; no cookie. How it is done stays **(check: builder)** | Section 15.3 |

### 14.1 Implementation verification, 28 November 2026 (#287)

The historical design checks above are not application acceptance. The
[wallet verification record](../../implementation/287-wallet-verification.md)
records the production local build, fixture-backed Cypress results and a
row-by-row source audit at release baseline `b759cef9`. Real Eternl on Preview,
offline transaction signing, VoiceOver/NVDA and 200% browser zoom remain
unverified. No deposit or wallet-copy claim was validated by a mock wallet.

Section 5 describes the historical reusable login-file design. The current
release instead exposes a **CardanoSigner** challenge/sign-local/paste-response
flow; its browser coverage must not be reported as creating a reusable login
file or completing real offline delegation. No design decision is silently
reversed by this verification note.

Section 8 remains the intended permission contract, not a security guarantee.
The backend trace found missing reader/author binding covered by existing
[#338](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/338),
[#340](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/340) and
[#342](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/342), plus a
notification-recipient isolation gap described in the record's
[local permission diagnostic](../../implementation/287-wallet-verification.md#notification-isolation-defect).
The source audit and isolated controller diagnostic do not replace the live
visitor/non-owner/owner pass. These rows must not be signed off before their
server checks and Preview acceptance are complete.

## 15. Site preferences

Added on 19 November 2026 at Darlington's request: "in the wallet dropdown menu, users should be able to set the site preferences which will be persisted to local storage. explorer preferences, and 4 to 5 others that make sense." Design only. Boards `Preferences`, `Preferences: saved`, `Preferences: could not save` and `Preferences: reset to defaults` on page `13 Wallet and account`, each at 1280 and 375 px in light and dark; flow "Set preferences" in View mode. Penpot revision 768; redrawn with the seventh group at revision 1693 (section 15.11).

> **Changed in December 2026.** Section 15.12 replaces the 560 px dialog, its seven chip groups, the Done button and the GovTool button described below. The choices, defaults, links and language rules of 15.2 to 15.5 still apply.

### 15.1 Where it opens from

- **Signed in:** a Preferences row in the account menu, in every variant, above Sign out / switch wallet.
- **Not signed in (decided by Darlington, 21 November 2026: "as drawn"):** the account menu sits behind the wallet button, so a visitor without a wallet would have no way in. Spec 03 gives the wallet button a dropdown when no wallet is connected, and that dropdown carries a Preferences row under the Connect wallet button, as drawn in the fifth `Account menu` variant. There is no Preferences link in the footer for now; the alternative considered, a footer link, was not taken and can be added later without changing this row.
- **Below 1024 px** the header's menu holds Language and Theme (spec 03). A Preferences row belongs in that menu beside them, signed in or not. It is drawn since revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)): on both Shell boards of page `07 Shell` the signed-out and the signed-in mobile menu each carry a Preferences row, and so does the signed-out wallet dropdown (read from the read-back of revision 1693). The order of that menu was decided on 20 November 2026: the top navigation items first, then the footer-only links below them in a secondary treatment (spec 03, section 4.2).
- Preferences is a dialog, not a route. It has the modal anatomy of section 3, 560 px wide from 768 px. Closing it returns focus to the row that opened it. No URL changes, so nothing about a preference can be shared or bookmarked by accident.

### 15.2 The six preferences, and a seventh

A seventh preference, **Governance action view**, was decided on 19 and 20 November 2026 and is the second row of the table; its rules are section 15.10. The boards draw seven groups since revision 1693 (section 15.11); they drew six until then.

| Preference | Choices (default first) | What it changes | Grounded in |
| --- | --- | --- | --- |
| Block explorer | **Cardanoscan**, Cexplorer, AdaStat | Every "View transaction", address and DRep explorer link on the site, on mainnet and preview | Five call sites build `${urls.cexplorerUrl}/tx/{hash}` by hand today; the #238 build tickets and Darlington's answer on #241 set Cardanoscan as the default. AdaStat as the third choice: **decided 21 November 2026**, "AdaStat, adalink was a typo" |
| Governance action view | **1694.io**, GovTool, AdaStat | Which links a governance action carries, and in what order (section 15.10). It never changes a transaction, stake address or DRep link | Decided by Darlington, 19 and 20 November 2026 ([#361](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/361)); drawn at revision 1693 (section 15.11) |
| Theme | **System**, Light, Dark | The colour theme | Spec 03's theme menu (Light, Dark, Match system) |
| Language | The browser's language if supported, otherwise **English**; six languages | The interface language | Spec 03's language menu; `[locale]` is part of every route |
| Ada amounts | **Full** (₳ 2,960,000.00), Short (₳ 2.96M) | How amounts in lists and tables are written | `lib/utils.ts` has `formatAsCurrency` (full) and `shortNumber` (K, M, B) and pages choose between them case by case |
| Dates | **Date** (8 July 2026), Time since (3 days ago) | How dates in lists are written | The timeline and the source line already mix both; `formatNumberTimeToReadable` hard-codes `en-US` |
| Time of day | **UTC** (14:02 UTC), My time zone (17:02, zone named) | Times on votes and transactions | Timeline vote times are drawn in UTC |

**The defaults are decided** (Darlington, 21 November 2026: "Defaults it is", asked about full ada amounts, date and UTC): Ada amounts **Full**, Dates **Date**, Time of day **UTC**, with the other defaults as the table gives them.

Each choice is a group of toggle chips (the `Toggle chip` library component: the chosen one has a check mark and a heavier outline), or the Select button for Language because six chips do not fit. Ada amounts, Dates and Time of day show a one-line example of the current choice under the chips.

Rules for the formatting preferences:

- **Ada amounts.** Full writes amounts in lists, tables and dialogs out. Headline figures that the designs abbreviate (voting power on a profile, the home page figures) stay abbreviated. Short abbreviates lists and tables too. In both, the exact amount is available on focus and hover and to assistive technology. Anything the person is about to sign (a deposit, a fee, a delegation summary) is always written in full, whatever the preference.
- **Dates.** The epoch is always shown beside the date in either style. With "Time since", the exact date and time are in the element's machine-readable value and on focus and hover.
- **Time of day.** "My time zone" names the zone or offset beside the time, so a screenshot is never ambiguous.
- Numbers, dates and the names of months follow the active language in every case.

Considered and left out:

| Candidate | Why not |
| --- | --- |
| Timeline default filters, default sort, rows per page | Specs 05 (decision 6), 06 (section 2) and 07 (section 3) say the URL alone decides what a page shows. A stored default would make the same link open differently for different people |
| Remembered tab | The same rule. `DREP_LAST_TAB_*` in local storage is to be removed, not promoted to a preference |
| DRep IDs shortened or in full | The copy button already gives the whole ID (spec 05, section 8), and full IDs do not fit a 375 px row |
| Opening external links in the same tab | Spec 07's handoff rule is a new tab, so that 1694.io stays where it was |
| Notifications, the two-week session | Kept by the server or the session, not by the browser's preferences |

### 15.3 Theme and Language: one setting, two places

The header keeps its language and theme buttons (spec 03). They are not removed and not duplicated: the header button and the row in Preferences read and write **the same stored value**, so changing one changes the other at once. Preferences says so under each ("The same setting as the theme button in the header").

| | Header | Preferences |
| --- | --- | --- |
| Theme | Quick switch from 768 px; in the menu below | The same three choices |
| Language | Quick switch from 768 px; in the menu below | The same six languages |
| The other five | Not in the header | Only here |

Language has one more rule. The language is part of every page address, and **a page address that names a language always wins**. Choosing a language in either place navigates to the same page in that language. The stored choice is used only when someone arrives at an address with no language in it.

**No language cookie (decided by Darlington, 21 November 2026):** "Yes, no cookie, browser default or url path", asked whether the language is picked in the browser after load with no cookie. The order is:

1. **The URL path**, when the address names a language. It always wins.
2. Otherwise **the stored choice**, if the reader has made one. It is in local storage (section 15.4), so only the browser can read it.
3. Otherwise **the browser's default language**, when it is one of the six.
4. Otherwise English.

His words name the URL path and the browser default; step 2 is the rule this section already had, kept between them. **The order of the four steps is settled:** decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"); section 11, row 12. No cookie is set or read for the language at any step. How an address with no language reaches the right one without a cookie is for the build **(check: builder)**: today the server sends every such address to `/en` without looking at the browser's language (section 15.4), so either the server reads the browser's language from the request and the browser then applies a stored choice, or the browser does both after load.

### 15.4 Behaviour and storage

- **No Save button.** A choice applies at once and is written at once. A status line confirms it: "Saved on this device". Done closes the dialog.
- **Reset to defaults** puts all seven back, removes the stored entry and says "Reset to defaults · saved on this device", with Undo while the dialog stays open.
- **On this device only.** One versioned entry in the browser's local storage for the site, for example `1694.preferences` holding `{ "v": 1, "explorer": "cardanoscan", … }`. Only values that differ from the defaults need to be stored. An unknown key or value is ignored and its default used.
- **Per browser, not per account.** Preferences are not linked to a wallet, a stake address or a DRep. Signing in, signing out or switching account does not change them, and signing out does not clear them. Another browser or device starts from the defaults. The mainnet and preview sites are different origins and keep separate preferences.
- **Nothing is sent to the server.** Preferences are not added to API requests, not stored with the session and not reported. The dialog says so in its first line. Two points need care, and both are flagged for implementation: the theme must be applied before first paint from local storage by an inline script, not from a cookie; and the language of a bare address is chosen on the server today (`proxy.js` redirects every address without a language to `/en`), where local storage cannot be read. Remembering the language for such an address therefore needs either a redirect in the browser or a cookie, and a cookie is sent to the server. **Decided on 21 November 2026: no cookie** ("Yes, no cookie, browser default or url path"); the order is in section 15.3 and the mechanism is the builder's to settle.
- **Storage unavailable** (blocked by the browser, private mode, storage full): the choices still apply on the open tab, kept in memory, until it is closed. The dialog shows a warning, "We could not save your preferences", says why and for how long the choices hold, and offers Try again. Nothing else on the site depends on preferences being saved, and no page shows an error because of it.
- **Other tabs** of the site pick up a change when it is written.
- **Server-rendered pages** are produced with the defaults, since the server cannot read local storage. Preferences are applied in the browser without a visible flash of the wrong theme, and explorer links are complete before they can be followed.
- Preferences never hold a filter, a sort order, a page number or a tab.

### 15.5 Explorer links

One function builds every explorer URL from the kind of link, the identifier, the site's network and the preference. No component concatenates one.

| Explorer | Transaction | Stake address | DRep | Preview host |
| --- | --- | --- | --- | --- |
| Cardanoscan (default) | `cardanoscan.io/transaction/{hash}` | `cardanoscan.io/stakekey/{address}` | `cardanoscan.io/drep/{id}` | `preview.cardanoscan.io` |
| Cexplorer | `cexplorer.io/tx/{hash}` | `cexplorer.io/stake/{address}` | `cexplorer.io/drep/{id}` | `preview.cexplorer.io` |
| AdaStat | `adastat.net/transactions/{hash}` | `adastat.net/accounts/{address}` | `adastat.net/dreps/{id}` | `preview.adastat.net` |

AdaStat is the third explorer (**decided by Darlington, 21 November 2026**: "AdaStat, adalink was a typo"). Only the Cexplorer transaction pattern is in the code today. The other patterns and the preview hosts were written from memory of those sites and could not be fetched while this was written (the explorers refuse automated requests). **Verify each one before it ships**, and make them configuration, not constants. If an explorer has no page for a kind of link on a network, that link falls back to the default explorer and does not break.

The link text stays "View transaction ↗" whatever the preference; its accessible name includes the explorer ("View transaction on Cardanoscan, opens in a new tab"). Governance action links are separate from this preference and do not change with it: they follow the Governance action view preference (section 15.10; spec 07, section 8).

### 15.6 States, accessibility and coverage

| State | Board family | What is drawn |
| --- | --- | --- |
| Defaults | `Preferences` | The seven groups at their defaults (six until revision 1693); Done, Reset to defaults |
| Saved | `Preferences: saved` | Cexplorer and Short chosen; "Saved on this device" |
| Could not save | `Preferences: could not save` | The same choices; the warning with Try again |
| Reset | `Preferences: reset to defaults` | Defaults again; "Reset to defaults · saved on this device" and Undo |
| Entry | `Account menu` | The Preferences row in the four signed-in variants and the not-signed-in variant |

- Each chip group is a radio group with a visible label: arrow keys move the choice, Tab moves between groups. The Language select is labelled. Chips are 36 px tall with 8 px between them; rows in the menu are 44 px.
- "Saved on this device", the reset message and the warning are announced politely, once per change. Focus stays on the control that was used.
- The chosen chip is marked by a check and outline weight, not by colour alone.
- At 375 px the dialog is the screen width less 16 px each side, chips wrap, and Done is full width above Reset to defaults.
- 16 new boards (four states at 1280 and 375 px, light and dark). The 16 `Account menu` boards were redrawn with the new row and variant, including the five translated languages. The Preferences dialog itself is drawn in English only; "Preferences" in the menu is translated, as an unreviewed draft.

<a id="157-for-darlington-to-confirm"></a>

### 15.7 Confirmed by Darlington, 21 November 2026

Nothing is left to confirm. The four points this section listed were answered by Darlington on 21 November 2026:

| Point | His answer | Decided |
| --- | --- | --- |
| How a visitor who is not signed in reaches Preferences | "as drawn" | The Preferences row in the wallet button's dropdown, as drawn; no footer link for now (15.1) |
| Whether remembering the language may use a cookie | "Yes, no cookie, browser default or url path" | No language cookie. The URL path, then the stored choice, then the browser's default language, then English (15.3) |
| The defaults | "Defaults it is" | Full ada amounts, Date, UTC, and the other defaults of the table in 15.2 |
| AdaStat as a third explorer choice | "AdaStat, adalink was a typo" | AdaStat is the third block explorer and the second link on governance actions; AdaLink was never meant (15.2, 15.5; spec 07, section 8) |

### 15.8 Acceptance criteria for implementation

1. Preferences opens from the account menu when signed in and from the Preferences row of the wallet button's dropdown when not, at every width. There is no Preferences link in the footer.
2. Changing the block explorer changes every transaction, address and DRep explorer link on the site, on both networks, with no link left pointing at a hard-coded explorer.
3. Theme and Language in Preferences and in the header always show the same value. A URL that names a language is never overridden. No cookie holds the language: an address that names none gets the stored choice, otherwise the browser's default language if it is one of the six, otherwise English.
4. Every preference survives a reload and a sign-out, differs between two browsers, and is absent from every request the site makes.
5. With storage blocked, choices apply for the tab, the warning is shown, and no page fails.
6. Reset restores all seven defaults and removes the stored entry.
7. No preference stores or restores a filter, sort order, page or tab.
8. Amounts being signed are written in full whatever the Ada amounts preference.
9. The Governance action view group is shown and saves its choice whether or not the 1694.io governance action page exists. Until that page exists, every value gives GovTool then AdaStat and no link to 1694.io; once it exists the saved choice applies without asking again.
10. With the page available: 1694.io chosen gives the 1694.io link alone; GovTool or AdaStat chosen gives the 1694.io link first and then the chosen one; the external view that was not chosen is never shown. Changing this preference leaves every explorer link unchanged, and the reverse.

### 15.9 What has and has not been checked

Checked on 19 November 2026 at Penpot revision 768, together with the #241 boards; the full table is in [spec 07, section 14](07-activity-and-governance.md#14-evidence-and-open-limitations).

- Geometry, target size, overlap, contrast and text fit pass for the whole file with no failures, the 16 preferences boards and 16 account menu boards included.
- All 16 preferences boards and five account menu boards were rendered by Penpot; three preferences boards and one account menu board were looked at closely.
- Clicked in Penpot's viewer: account menu to Preferences, a choice to Saved, Saved to Reset, and Done back to the menu at 375 px dark. The other 56 preference links were checked by structure only.
- Board ids (1280 px light): Account menu `a65ed77d-1058-53a9-b06d-4793ea3a523d`, Preferences `8d316351-ed2f-56c2-a2f7-804d36ac6205`, saved `2dd44404-ca11-5016-ac1c-f6f054d45653`, could not save `4450359b-382c-5c9c-acdf-bed7647e1aa5`, reset `7f957076-7004-53a2-abb5-b49ca2487c91`.

Not checked: the explorer URL patterns (15.5); any behaviour of local storage, which a design file cannot run; the shell boards on page 07, which showed the menu without a Preferences row until revision 1693 (section 15.1); translations of the dialog, which is English only; no independent design review.

### 15.10 Governance action view

**Decided by Darlington, 19 and 20 November 2026.** 1694.io is getting its own governance action page, designed in [#361](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/361), and the reader chooses where a governance action opens. His words: "Since we're adding our own gov actions view, we will need to add our own link next to adastat and govtool. When the user selects our view, we only show our link. If they select either of the two, we show both our link (first), then their select pages that shows link. On pages that do we can go with their selection." Build tickets [#323](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/323) (the stored value), [#324](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/324) (the links), [#325](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/325) (the control) and [#327](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/327) (the reference card).

1. **The preference.** A seventh group, Governance action view, with three choices: **1694.io** (default), GovTool and AdaStat. It is a chip group built like Block explorer and sits directly after it, as drawn at revision 1693 (section 15.11). It saves, announces "Saved on this device" and resets like the other groups, and every rule of section 15.4 applies to it.
2. **Shown now** ("Governance action view setting: we can show them now", 20 November 2026; this replaces the earlier decision to hide it until the page is live). The group is visible and its choice is saved whether or not the 1694.io page exists.
3. **Separate from Block explorer.** Its own stored value, default and list. Changing one never changes the other, although AdaStat is a choice in both.
4. **Where links are shown as a set** (the governance reference card and the handoffs of spec 07, sections 7 and 8): with 1694.io chosen, only the 1694.io link. With GovTool or AdaStat chosen, the 1694.io link first, then the chosen one. The external view that was not chosen is not shown.
5. **Where a place shows one link only** (the compact card on the Timeline), it follows the reader's selection: the 1694.io link when 1694.io is chosen, which is the default, otherwise the chosen external link.
6. **On the governance action page itself the 1694.io link is left out.** Nothing is shown with 1694.io chosen; only the chosen external link with GovTool or AdaStat chosen.
7. **Until the 1694.io page exists**, links keep GovTool then AdaStat for every saved value, a one-link place keeps GovTool, and no link to 1694.io is made. The line under the group's label says so, and **stays showing until the page exists** (**decided by Darlington, 21 November 2026**: "Lets keep it showing"): "Your choice is saved. Until the 1694.io action page is available, action links use GovTool and AdaStat." It is shown for each of the three saved values and is removed in the same change that makes the page available. When the page becomes available the saved choice applies without being asked for again. The sentences that replace the line then, one for each choice, are in [spec 14](14-governance-actions.md), section 6.2: "Action links open the action’s page on 1694.io."; "Action links show the 1694.io page first, then GovTool. Where there is room for one link, it opens GovTool."; and the same for AdaStat.
8. **Not governed by the preference: things only GovTool can do**, such as voting, registering as a DRep and proposal discussion. They link to GovTool whatever is chosen, as a branded, prominent call to action where feasible ("These should usually be branded and prominent CTA when feasible"). Its look is drawn since revision 1693 on the budget boards, for a mandate action in voting ([spec 09](09-budget-proposals.md), section 8.3); the call to action on the governance action page itself belongs to #361.
9. **The 1694.io link** goes to `/cardano-governance-actions/<governance action id>`. It is a link inside the site: same tab, no ↗. **Its label is "View the action"** ([spec 14](14-governance-actions.md), section 6.2, #361).

Drawn at revision 1693: the seventh group and the line under it (section 15.11), and the GovTool call to action on the budget boards ([spec 09](09-budget-proposals.md), section 8.3). Not drawn: a Preferences board with GovTool or AdaStat selected, and the call to action of rule 8 inside the dialog.

### 15.11 Drawn at revision 1693: Governance action view, and the sign-out row

Drawn under [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367) on 21 November 2026. File `1694.io 2.0`, id `567e025f-9099-812e-8008-f346ae1e37b3`, **revision 1693**, written with the guarded writer and read back; page `13 Wallet and account` (id `7c27a93d-babd-5bb7-9874-eae83a13726c`) holds 237 boards, as before: none was added and none removed.

1. **Governance action view** is the seventh group of the Preferences dialog, directly after Block explorer: the chips 1694.io, GovTool and AdaStat, with 1694.io selected as the default.
2. **The line under its label** is that of section 15.10, rule 7, character for character: "Your choice is saved. Until the 1694.io action page is available, action links use GovTool and AdaStat." It is on all 17 boards.
3. **17 boards changed:** `Preferences`, `Preferences: saved`, `Preferences: could not save` and `Preferences: reset to defaults` at 1280 and 375 px in light and dark, and `Preferences — 1536 — light`. The 375 px boards are the mobile form of the dialog and carry the same group.
4. **The sign-out row.** The three wallet variants on all 16 `Account menu` boards end with "Sign out / switch wallet"; the login-file variant keeps "Sign out" (section 10).

| Family | Boards | Sizes and themes, with each board's id |
| --- | --- | --- |
| `Preferences` | 5 | 1280 light `8d316351-ed2f-56c2-a2f7-804d36ac6205`; 375 light `ddc0a607-baa3-5836-a4e1-e660253465ad`; 1280 dark `b17995dc-d6a0-5d7c-851c-2e6cbbb0aa36`; 375 dark `87f242fb-7f2c-52a6-bcd9-ad32eb5c9389`; 1536 light `3d146a67-40be-5f64-bd35-745a535a8a33` |
| `Preferences: saved` | 4 | 1280 light `2dd44404-ca11-5016-ac1c-f6f054d45653`; 375 light `07aedfe0-d1b1-55ee-864e-596c31ed607e`; 1280 dark `60baafdc-80b4-5f7e-87c3-176cf485ad97`; 375 dark `8cefcc38-87aa-5c0d-ae61-607ead1f8dcc` |
| `Preferences: could not save` | 4 | 1280 light `4450359b-382c-5c9c-acdf-bed7647e1aa5`; 375 light `837367ef-040d-5722-9944-5112b09e86a8`; 1280 dark `f91cd1ee-e784-51a9-a480-ecac122426f6`; 375 dark `f900c113-ef1f-5682-baec-c5c643bb6e2c` |
| `Preferences: reset to defaults` | 4 | 1280 light `7f957076-7004-53a2-abb5-b49ca2487c91`; 375 light `ab1535cd-d8a2-58be-bf85-727b6029778d`; 1280 dark `5387266a-cd58-5ead-a486-af65f65764ef`; 375 dark `0b9e3707-52e3-5312-815b-85a9045d1332` |
| `Account menu` | 16 | The first board, 1280 light, is `a65ed77d-1058-53a9-b06d-4793ea3a523d`; the others (768 light, 375 light, 1280 and 375 dark, the five languages at 1280 and 375 light, and Chinese at 1280 dark) are in the read-back |

The ids are those the boards had before the pass: each board was replaced in place.

**Not drawn, and open:**

- **#406 drawn, revision 1933:** GovTool-selected and AdaStat-selected Preferences dialogs are drawn at 375, 768, 1280 and 1536 px, in both themes; see [the #406 completion record](406-design-cleanup-completion.md).
- **#406 drawn, revision 1933:** the dialog includes the branded GovTool call to action of section 15.10, rule 8.
- The 44 new #406 state boards, including Preferences, remain English; only the scoped #367 families are translated. #406 has published 870 unreviewed language-draft boards (174 scoped #367 sources × five languages) at the existing source widths/themes on new review pages 20–24. Native rendering and changed-board text fit have passed after the revision-1933 footer correction; final whole-file checks and the native validator gate remain pending. These review boards intentionally have no prototype interactions; community language review remains open. See [the #406 completion record](406-design-cleanup-completion.md).
- The line of item 2 comes off the boards when the 1694.io governance action page is live (#361).
- No independent design review, and Darlington has not seen these boards.

**Checks.** The build as written passed the whole-file audits with no failure, and the writer verified the read-back against the build ([spec 03](03-design-system-and-shell.md), section 11.2). The checks on the read-back, Penpot's validator, the native renders and the two prototype clicks are in [spec 09](09-budget-proposals.md), section 19.4a: none failed, 1,221 of 1,221 new or changed boards rendered, and both clicks landed. The pass ended at revision 1736 after two further writes, which changed no board of this document (spec 09, section 19.2d).

### 15.12 Full-width list with search, December 2026

Built from the prototype "D. Search and list", which Darlington chose from four alternatives. No Penpot board draws it yet; the `Preferences` boards of 15.11 show the earlier dialog.

- **Layout.** The dialog fills the window less a small margin. Each preference is one row with its current value, under six headings: Appearance, Amounts and dates, Links, Voting Center, Notifications, This device. A row opens to its choices, its example and, when it differs from the default, **Back to default**.
- **Finding a row.** Search matches the name, section, help text and choices. **Changed (n)** lists the rows that differ from their default. **Expand all / Collapse all** opens or closes every row, and that choice is remembered on the device.
- **Closing.** Changes save as they are made, so there is no Done button. Close and Escape return the focus as in 15.1.
- **Added preferences** (default first):

| Preference | Choices | What it changes |
| --- | --- | --- |
| Text size | **Standard**, Large (112.5%), Largest (125%) | Everything sized in rem, on top of browser zoom |
| Reduce motion | **Off**, On | Stops animations, transitions and smooth scrolling, as the device setting does |
| Open the AI drafting panel | **Off**, On | Whether the panel starts open in the Voting Center; opening or closing the panel changes it too |
| Remember pages you visit | **On**, Off | Whether opened pages are recorded and listed in search. Off keeps the pages already recorded until **Clear list** |

- **Notifications** is a link to the notification settings page. Those choices are saved to the account, not the browser.
- **Storage.** Local storage still holds the entry of 15.4 and is read first. Every save is also copied to the browser's settings database (IndexedDB `1694`, store `settings`), which restores the preferences if local storage is cleared. Reset removes both.
