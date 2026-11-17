# 04 — Wallet sign-in, ownership and account states

Design specification for [#238](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/238). Design only: nothing here changes application code. Where this document proposes behaviour the site does not have today, it says so, and section 11 lists every such point as a decision for implementation.

- Penpot file "1694.io 2.0", page `13 Wallet and account`, revision 362.
- Builds on [03 — design system and shell](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/36c597bb6f413f4ca6006d61f8223ea467233eb8/docs/specs/ui-ux/03-design-system-and-shell.md) and the [redesign brief](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/36c597bb6f413f4ca6006d61f8223ea467233eb8/docs/specs/ui-ux/01-redesign-brief.md) (decisions D3 and D8), both still in merge request !527.
- Code baseline: `dev` at `a7105a56850a`, read on 17 November 2026.
- Status: drafted. Darlington answered the five open points on 17 November 2026 (section 14); the page as a whole still awaits his review. No independent design review yet.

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
- Title in `heading.4`, a 40 px close button, then the badge row, the body, and the actions: one primary button and at most one text button.
- A modal that needs an answer (Session ended, Signed out: account changed, Unsaved changes) has no close button. Escape and the scrim do nothing there.
- Waiting on the wallet is the pending button "Waiting for wallet…" beside Cancel. Cancel always says what it leaves unchanged on the next screen.
- Focus moves to the modal's title on open, stays inside it, and returns to the control that opened it on close. Changes of state inside an open modal (waiting, declined, failed) are announced. These are requirements for the build; Penpot cannot show them.
- The modals are compositions of library parts (Button, Badge, Network label, Alert, Field, Icon button). No new library component was needed. Three small patterns are new and are candidates for the library when they are built: the row button used for wallets and signing methods, the three-step bar of the login file flow, and the progress list of a submitted transaction.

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

The account menu opens from the wallet button in the header and replaces the owner side bar (decision D8). Four variants on the `Account menu` boards:

| Variant | Contents |
| --- | --- |
| Signed in, no DRep | Address, "Connected with" the wallet, network label; My voter page, Claim a DRep profile; Sign out |
| DRep owner | The same head; My DRep profile, Edit profile, Write a note, My voter page; Sign out |
| Several profiles | A "Your profiles" list with the current one checked, long names truncated; then the owner entries for the current profile |
| Signed in with a login file | "Signed in with a login file" in place of the wallet name |

"Sign out" replaces "Disconnect" everywhere because it also applies to a login file (decided by Darlington, 17 November 2026). The wallet dropdown and mobile menu on the shell boards of #237 were changed to match in revision 362.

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

208 boards on page `13 Wallet and account`.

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
2. "Sign out", not "Disconnect" (section 10).
3. The keep-me-signed-in period is two weeks. The code beside the checkbox also names 24 hours; that is for implementation to reconcile.
4. A change of account in the wallet while signed in signs the person out (section 6).
5. A signed-in person who owns no DRep sees "Claim a DRep profile" in the account menu, as drawn.
