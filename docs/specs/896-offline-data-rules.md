# Rules for data kept offline (#896)

What 1694.io may keep on a person's device, for how long, how a saved copy is labelled, and when it is wiped. This ticket adds no code. #897 (visited pages), #898 (chosen pages) and #899 (drafts) build on these rules.

Three things hold everywhere:

- **Only what is listed here is saved.** A page, route or query that is not listed is refused, including one added later.
- **A saved copy never passes for a current one.** It says when it was saved, and live figures disappear when they are too old.
- **Nothing is sent from a saved copy.** Voting, signing and submitting wait for a connection.

## Requirements

| ID  | Requirement                                                                                                                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Only the [listed pages](#pages) and [listed answers](#answers) are saved. Everything else is refused by default                                 |
| R2  | A listed answer is the same signed in and signed out, and is requested without cookies                                                          |
| R3  | Session data, private notes, note keys, private reports and personalised answers are never saved                                                |
| R4  | Every saved item has a [data type](#age) with a maximum age and a stated behaviour at that age                                                  |
| R5  | Every saved view shows "Saved at" with the time, and [keeps any stale warning](#label) the data already had                                     |
| R6  | Signing out and changing account [wipe every saved page and answer](#sign-out-and-account-change) in all open tabs. An expired session does not |
| R7  | [Drafts](#drafts) stay on the device after signing out, and open only for the account and network that wrote them                               |
| R8  | [Actions](#actions) are unavailable on a saved view. No signed transaction, vote, note or comment is queued                                     |
| R9  | A [guard test](#guard-test) fails when a private or personalised route is added to the list                                                     |

## Where data goes

| Store         | Holds                                                                | Written by                              |
| ------------- | -------------------------------------------------------------------- | --------------------------------------- |
| Cache Storage | Listed pages (HTML and RSC) and the static files of the same release | The service worker, from the network    |
| IndexedDB     | Listed answers                                                       | The React Query persister, by query key |

- The service worker never saves a response from the API origin. An answer can reach the device only through the query list.
- The worker saves the response the server sent, never the rendered page. After loading, a signed-in page also shows personal content, such as the reader's own vote.
- `Cache-Control` headers stay as they are. The list is the exception to `no-store`, and it lives in our code, not in the headers. Nothing changes for Cloudflare or any other shared cache.

## Pages

Each page is allowed in all six languages. The path must match exactly.

| Page              | Path after the language                  | Query parameters allowed |
| ----------------- | ---------------------------------------- | ------------------------ |
| Proposal          | `/cardano-governance-proposals/[id]`     | None                     |
| Governance action | `/cardano-governance-actions/[id]`       | None                     |
| DRep profile      | `/dreps/[drepid]`                        | None                     |
| DRep votes        | `/dreps/[drepid]/votes`                  | `page`                   |
| CIP-1694          | `/learn/cip-1694`                        | None                     |
| Constitution      | `/learn/cardano-governance-constitution` | `version`, `from`, `to`  |
| Action types      | `/learn/cardano-governance-action-types` | None                     |
| AI agents         | `/learn/ai-agents`                       | None                     |
| Saved list        | `/saved`                                 | None                     |

- `/saved` ([#898](898-save-for-offline.md)) holds nothing about the reader. The server sends the same empty list to everyone, and the browser fills it in from the device. It keeps as long as learn text.
- `/dreps/list`, `/dreps/notes`, `/dreps/register` and `/dreps/workflow` are not DRep profiles, although they fit the pattern. Use [`drepSiblingRoutes`](../../frontend/src/lib/profileTabs.ts) to tell them apart.
- An address with any other query parameter is not saved. A parameter can carry a token or change the content. The one exception is `_rsc`, which Next.js adds to its own page data requests.
- Save only a `200` response to a `GET`, from our own origin, that arrived in full, was not redirected and sets no cookie.
- **`200` does not prove that the page loaded.** [`proxy.js`](../../frontend/src/proxy.js) answers `404` and `503` only for whole documents. An in-app visit (RSC) skips that check, so an error or "not found" page can arrive as `200`. Save a page only when its main content was found, and never replace a good copy with a failed one.
- **A prefetch is not a visit.** Next.js loads linked pages in advance, often only in part. Refuse any request with `Next-Router-Prefetch`, or with `prefetch` in `Purpose` or `Sec-Purpose`. Otherwise pages nobody opened would push out the 50 visited ones.
- These pages are the same for everyone. The server renders them without reading cookies, and #897 must keep it that way.
- Links to a DRep across the site open the Timeline tab ([`drepLinkPath`](../../frontend/src/lib/profileTabs.ts)), which is not saved. Visiting any tab of a DRep therefore also saves its Profile tab, and an unsaved tab opens Profile offline ([#897](897-visited-pages-offline.md)).

**Refused, and why**

| Page                                                             | Reason                                                   |
| ---------------------------------------------------------------- | -------------------------------------------------------- |
| Home, directories, analytics, Pulse                              | Mostly live figures, which are misleading when old       |
| Action votes, DRep delegators                                    | Long live lists, saved only in part                      |
| DRep notes, DRep timeline, single notes                          | The answer includes private notes the reader may see     |
| DRep settings, registration and profile editing                  | Personal, and useless offline                            |
| Voting Center, donations, notifications, review, claims          | Personal or restricted                                   |
| Surveys, entities, funding groups, voters, transactions, roadmap | Not asked for. Each can be added later through this list |
| `/api/*`, `/dev/*` and the internal `*-status` pages             | Not pages for readers                                    |

## Answers

All are `GET` requests to the API. "Type" is explained under [Age](#age).

| Used on       | Query key                   | Route                                                      | Type               |
| ------------- | --------------------------- | ---------------------------------------------------------- | ------------------ |
| Proposal      | `proposal-detail-page`      | `/actions-proposals/:id`, `/actions-proposals/records/:id` | Text, live figures |
| Proposal      | `cycle-freshness`           | `/actions-proposals/freshness`                             | Live figures       |
| Proposal      | `proposalPollTally`         | `/actions-proposals/:id/poll/tally`                        | Live or final      |
| Proposal      | `budgetBallotVoters`        | `/actions-proposals/:id/budget-ballot-voters`              | Live or final      |
| Proposal      | `cycle-summary-cards`       | `/funding-groups/:group/cycles/:cycle/summary`             | Live or final      |
| Proposal      | `userParticipation`         | `/metrics/catalyst-proposals/:username`                    | Live figures       |
| Action, votes | `getVoteRationaleKey`       | `/dreps/vote-rationale`                                    | Text               |
| DRep profile  | `getSingleDRepKey`          | `/dreps/:voterId/voter`                                    | Text, live figures |
| DRep profile  | `getDRepMetadataKey`        | `/dreps/:voterId/metadata`                                 | Text               |
| DRep profile  | `getDRepParticipationKey`   | `/dreps/:voterId/governance-participation`                 | Live figures       |
| DRep profile  | `drepRationaleRate`         | `/dreps/:voterId/rationale-rate`                           | Live figures       |
| DRep votes    | `getDRepGovActionsVotesKey` | `/dreps/:voterId/gov-actions-votes`                        | Text, live figures |
| DRep votes    | `drepBudgetBallots`         | `/dreps/:drepId/budget-ballot-votes`                       | Live or final      |

The governance action and learn pages carry their main content in the page itself. It follows the same ages.

"Live or final" means live figures until the answer itself says that the result is final.

`cycle-summary-cards` is the key the proposal page reads. Its source, `cycle-summary-response`, is always fetched again, so a saved copy of it would never be shown.

- **No cookies.** Request these routes with `credentials: 'omit'`, or `withCredentials: false` in axios. `proposal-detail-page` already does. The other calls use the shared axios client, which sends cookies by default, so each of them needs changing.
- **Match the whole key.** A listed name with an unexpected shape is refused. So is any key that holds a session generation, a stake address or a role.
- **Save only real content.** `proposal-detail-page` can succeed with `status: 'failed'` or `'not-found'`. Neither is saved, and neither is a `'found'` that only repeats the earlier copy after a failed refresh.
- **Respect removal.** When the server answers `404` or `410` for something saved, delete the copy.

**Refused, and why**

| Route or data                                                                                       | Reason                                                                                                       |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `/auth/*`, sessions, roles, note keys, signatures                                                   | Secrets                                                                                                      |
| `/notes/*`, `/dreps/:voterId/activity`, `/comments/*`, `/reactions/*`                               | The answer changes with the reader                                                                           |
| `/actions-proposals/:id/eligibility`, claimed profiles, ownership checks                            | About the reader                                                                                             |
| `/voters/:stakeKey/delegation`                                                                      | Public, but the site asks it about the reader's own wallet                                                   |
| `/actions-proposals/:id/comments`                                                                   | People can delete a comment, and moderators can remove one. The source request also asks for who reported it |
| `/dreps` directory                                                                                  | Can be sorted by how well DReps match the reader's votes                                                     |
| `/surveys`                                                                                          | `mine` returns the reader's own surveys                                                                      |
| Everything under `/voting-center`, `/notifications`, `/entity-review`, `/footer/community-feedback` | Personal, private or restricted                                                                              |
| ADA Handle lookups                                                                                  | A handle can change hands. The page shows the ID instead                                                     |
| `/dreps/media` pictures                                                                             | From the API origin. The page shows its placeholder                                                          |

A refused part of a saved page says "Needs a connection". It is never shown as empty or zero.

## Age

| Data type         | Examples                                                                                                      | Maximum age | At that age                                  | Deleted after |
| ----------------- | ------------------------------------------------------------------------------------------------------------- | ----------- | -------------------------------------------- | ------------- |
| **Learn text**    | CIP-1694, the constitution, action types                                                                      | 30 days     | Kept, with the stronger warning              | 90 days       |
| **Text**          | Proposal and action text, DRep profile, rationales, a vote on a closed action or ballot                       | 7 days      | Kept, with the stronger warning              | 30 days       |
| **Final results** | The result of a closed poll, or of an enacted, expired or dropped action                                      | 7 days      | Kept, with the stronger warning              | 30 days       |
| **Live figures**  | Tallies, turnout, voting power, delegators, participation, status, amounts paid, a vote that can still change | 24 hours    | Hidden: "Too old to show. Connect to update" | 30 days       |

- 24 hours is the limit [`isMetricsStale`](../../frontend/src/lib/metricsFreshness.ts) already uses for figures.
- **A passed deadline hides live figures early.** If the copy holds a voting deadline or expiry that has passed, hide the status, tally and turnout at once. An open vote must not look open after it closes.
- **When it is unclear whether a result is final, treat it as live.**
- **Age starts when the network answered.** For an answer, that is React Query's `dataUpdatedAt` at that moment, not the time it was written to disk.
- **Live figures start earlier when they carry their own capture time**, such as `updatedAt` on site metrics. Never use the date a text was last edited: `attributes.updatedAt` on a proposal can be months old, and the copy would be deleted as soon as it was saved.
- **Only a new answer from the network resets the age.** Two things in the code reset it by mistake, and #897 must handle both:
  - Pages pass their server data to React Query as `initialData`, for example [`ProposalDetailClient`](../../frontend/src/components/proposals/ProposalDetailClient.tsx). Without `initialDataUpdatedAt`, React Query uses the current time, so opening an old saved page makes it look new. Pass the page's saved time.
  - When a refresh fails, `proposal-detail-page` succeeds with the earlier copy and `sourceFailed: true`. Keep the earlier time, do not save it again, and do not remove the label.
- **A saved time in the future counts as too old**, because the device clock was changed.
- **Too old is checked before the first paint.** Figures are also in the saved HTML, so hiding them after the page starts would show them for a moment. A page that cannot hide them in time is not opened after 24 hours. The offline page is shown instead.
- Expired copies are deleted when the site starts and before a copy is read, online or offline.
- A new release, or a change in the data format, drops saved pages and answers (#897). Drafts are kept.
- Visited pages are limited to the 50 opened most recently. Pages chosen in #898 do not count towards the limit, but follow the same ages.

## Label

A **saved view** is any page where at least one part came from the device. This is decided by where the data came from, not by `navigator.onLine`, which can say "online" when nothing loads.

- The label reads "Saved at" with the date and time in the reader's time zone. It stays visible at the top of the page, and screen readers announce it once.
- One label per page. It shows the time of the oldest part on the page.
- Past the maximum age it becomes the stronger warning: "Saved at (time). This may be out of date."
- It goes away only when every part has been read from the network again. A failed refresh that returns the earlier copy does not count.

### With an existing stale warning

A copy can hold an answer that was already behind when it was saved ([stale gateway answers](gateway-stale-freshness.md)). These are two facts, and both are shown.

| When saved    | Within the maximum age                                                      | Past it, text and final results                  | Past it, live figures |
| ------------- | --------------------------------------------------------------------------- | ------------------------------------------------ | --------------------- |
| Current       | "Saved at"                                                                  | Stronger warning                                 | Hidden                |
| Already stale | "Saved at", and the existing stale warning with "Already behind when saved" | Stronger warning, and the existing stale warning | Hidden                |

- Every existing flag is saved with its answer and shown again: `gatewayStale`, `stale` on an action, `stale` on a funding cycle, and `sourceFailed` on a proposal.
- On a saved view, judge the figures as they were at the saved time. Compared with the current time, every copy would look like a gateway fault after a day.
- "Saved at" never replaces the figure's own "updated" time. Both are shown.

## Sign-out and account change

A saved page is public, but the set of saved pages shows what someone read. On a shared device the next person should not see it.

| What happened                                    | Saved pages and answers | Personal answers in memory | Drafts |
| ------------------------------------------------ | ----------------------- | -------------------------- | ------ |
| The person signs out                             | Wiped                   | Removed                    | Kept   |
| The wallet changes to another account or network | Wiped                   | Removed                    | Kept   |
| Another account signs in after a session expired | Wiped                   | Removed                    | Kept   |
| The session expires, or the server refuses it    | Kept                    | Removed                    | Kept   |
| A first sign-in on a device with saved pages     | Kept                    | Nothing to remove          | Kept   |
| The person clears saved pages (#898)             | Wiped                   | Not affected               | Kept   |

An expired session does not wipe. A session lasts 24 hours, or 14 days when the person chose to be remembered. Someone who signed in yesterday for 24 hours and lost their connection today would lose every page when they need it. Their private data was never saved.

- To notice another account after expiry, keep the stake address and network of the last signed-in account beside the saved data. Drafts already store both.
- "Wiped" covers visited and chosen pages, their RSC responses and their answers. The static files of the release, the offline page, preferences and recent visits are not touched.

### `onSessionEnded()` is not enough

[`onSessionEnded()`](../../frontend/src/auth/sessionState.ts) runs only when a session expires or the server refuses it. Those are the cases that do **not** wipe. Signing out and changing the wallet account call `clearSession()` in [`authContext.tsx`](../../frontend/src/context/authContext.tsx), which tells no listener. No other tab is told either: it finds out when its next session check fails.

#897 therefore needs its own wipe event:

1. Raise it on sign-out, on a wallet account or network change, and on sign-in as a different account.
2. Send it to other tabs with `BroadcastChannel`, as [`settings/service.ts`](../../frontend/src/lib/settings/service.ts) does. Each tab removes its personal answers and stops saving until the wipe is done. After a sign-out, each tab also ends its own session.
3. Raise a stored **wipe number** first, then delete. Keep it in IndexedDB, because the service worker cannot read `localStorage`. Every write checks the number it started with, before and after writing, and deletes what it wrote if the number changed. A slow request or another tab cannot put a page back after the wipe. A tab checks the number again when it becomes visible, because a suspended tab can miss the message.
4. If deleting fails or the tab closes, the next start finishes the wipe before anything saved is read.
5. Signing out works offline too. The wipe does not wait for the server. The session cookie stays valid until the sign-out request arrives, for up to 14 days, and the page cannot delete it. Without a record of the sign-out, `reconnect()` in [`authService.ts`](../../frontend/src/auth/authService.ts) could sign the person in again on the next load. So:
   - Store a **pending sign-out** in IndexedDB before sending the request. Remove it only when the server confirms.
   - While it is there, no tab restores the session. The sign-out is sent first, at the next start or on reconnect. It is the one request that may be sent without a press.
   - A new sign-in waits for it or replaces it. An old sign-out must never be sent after a new sign-in, because it would end the new session.

## Drafts

Drafts are the person's own unsent work, so signing out never deletes them.

| Draft                                        | Kept in          | Age limit                   | Change                            |
| -------------------------------------------- | ---------------- | --------------------------- | --------------------------------- |
| Notes and DRep profiles                      | IndexedDB        | None                        | None                              |
| Voting Center choices and rationales         | `localStorage`   | None                        | None                              |
| Voting Center proposal chats                 | `localStorage`   | 30 days                     | None                              |
| Answers to a sealed survey                   | `localStorage`   | None                        | None                              |
| A survey already sent, until it is on chain  | `localStorage`   | None                        | None                              |
| Note responses and their picture receipts    | IndexedDB        | 30 days after the last edit | Moved to the shared store in #899 |
| Proposal comments and their picture receipts | IndexedDB        | 30 days after the last edit | Moved to the shared store in #899 |
| Claim and registration forms                 | `sessionStorage` | Until the tab closes        | None                              |

- A draft opens only for the account **and** network that wrote it. The site does not show it, or say that it exists, to anyone signed out or to another account. Voting Center and survey answers use the role's credential as the account.
- **Exception:** a [survey already sent](../../frontend/src/lib/sentSurveyDraft.ts) is kept by its transaction, not by account.
- **Known limit:** drafts are not encrypted. Someone who can open the browser's developer tools on a shared device can read them after a sign-out.
- A draft holds plain text and form values. It never holds a signature, a token or a key. [`profileDraft.ts`](../../frontend/src/lib/profileDraft.ts) already removes signing fields.
- 30 days matches the limit on transaction receipts and proposal chats.
- A draft is cleared only after the server confirms the send, or when the person deletes it.
- **Known limit:** the site must confirm the account with the server first. After a reload without a connection, drafts are safe but cannot be opened until the connection returns.

## Actions

| Action on a saved view                             | Rule                                           |
| -------------------------------------------------- | ---------------------------------------------- |
| Vote, delegate, sign, submit, register, claim      | Disabled, with a short reason beside it        |
| Send a note, response, comment, reaction or report | Disabled. Text already typed stays as a draft  |
| Sign in                                            | Disabled. It needs a challenge from the server |
| Read, copy, print, change language to a saved page | Works                                          |

- **A signed transaction is never queued or stored for later.** It can expire, and its inputs can be spent meanwhile.
- No Background Sync. On reconnect nothing is sent by itself, except a [sign-out](#sign-out-and-account-change) that could not reach the server. The person presses send.
- The worker answers only `GET` requests from storage. Everything else goes to the network and fails there.
- Actions return after a fresh answer has arrived for the item being acted on. An `online` event alone is not enough.

## Test cases

### Guard test

`backend/src/common/offline-allowlist.spec.ts`, added in #897 beside the list in `backend/src/common/offline-allowlist.contract.ts`. The frontend already imports contracts from that folder, so there is one list. The contract must have no imports. It also needs a `COPY` line in [`frontend/Dockerfile`](../../frontend/Dockerfile) and a mount in [`docker-compose.yaml`](../../docker-compose.yaml): [`sharedBackendContract.test.ts`](../../frontend/src/tests/build/sharedBackendContract.test.ts) fails without them.

For every listed answer, the test finds its controller method and fails unless all of these are true:

- it is a `GET` route that exists;
- neither the method nor its controller has a guard;
- it takes no request, header, cookie or session parameter;
- it sets no `private` cache header and no `Vary: Cookie`;
- its path matches none of the refused routes above. `/dreps` and `/surveys` there mean the lists themselves, not every route below them.

To prove that the guard works, the test also adds each of these to a copy of the list and expects a failure: `/notes/all`, `/notes/drep/:id`, `/dreps/:voterId/activity`, `/dreps/my-claimed-profiles`, `/actions-proposals/:id/eligibility`, `/auth/session`, `/voting-center/queue`.

### Cases by rule

| Rule | Ticket | Test                                                                                                                                                                                                                       |
| ---- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1   | #897   | Every `page.tsx` that is not listed is refused, and so is a made-up new one. `/dreps/list` and a listed page with an unknown parameter are refused                                                                         |
| R1   | #897   | A redirect, `404`, `503`, `POST`, or response that sets a cookie is not saved                                                                                                                                              |
| R1   | #897   | A prefetch is not saved. An in-app visit that returns `200` with an error or "not found" page is not saved, and does not replace a good copy                                                                               |
| R2   | #897   | Each listed page and answer is requested signed in and signed out against the same data. Both bodies are the same                                                                                                          |
| R2   | #897   | Listed answers are requested without a cookie while signed in                                                                                                                                                              |
| R3   | #897   | After a signed-in visit to each listed page, search Cache Storage and IndexedDB for the test account's stake address, private note, note key, own vote and report. Only the account marker and its drafts hold the address |
| R4   | #897   | With a fake clock: each type one minute before and after its maximum age, and after its deletion age                                                                                                                       |
| R4   | #897   | Opening a saved page, or a refresh that fails, changes neither its saved time nor its label                                                                                                                                |
| R4   | #897   | A proposal last edited a year ago is saved, and its text is shown without the stronger warning for 7 days                                                                                                                  |
| R4   | #897   | A passed deadline hides status and tally within 24 hours. A saved time in the future counts as too old                                                                                                                     |
| R4   | #897   | A page past 24 hours never paints a live figure, checked before scripts run                                                                                                                                                |
| R4   | #898   | A chosen page follows the same ages, and does not count towards the 50                                                                                                                                                     |
| R5   | #897   | Every cell of the [stale table](#with-an-existing-stale-warning), in all six languages                                                                                                                                     |
| R5   | #897   | A page made of parts saved at different times shows the oldest. The label goes only when all parts are fresh                                                                                                               |
| R6   | #897   | With two tabs open: sign out, change the wallet account, change network. Both tabs and both stores are empty of saved data                                                                                                 |
| R6   | #897   | An expired session keeps saved pages. The same account signing in again keeps them, and another account wipes them                                                                                                         |
| R6   | #897   | A request that finishes after the wipe saves nothing. A failed or interrupted wipe finishes at the next start, before any read                                                                                             |
| R6   | #897   | Signing out offline wipes. A reload after reconnecting does not sign the person in again, and the server session ends. A new sign-in made first is not ended by the old sign-out                                           |
| R7   | #899   | After signing out, a draft is not visible. It returns for the same account and network, and not for another                                                                                                                |
| R7   | #899   | A response or comment draft is deleted 30 days after its last edit                                                                                                                                                         |
| R8   | #897   | Every action above is disabled on a saved view, and returns only after a fresh answer                                                                                                                                      |
| R8   | #897   | Offline, a submit fails at once. After reconnecting, nothing is sent by itself except a pending sign-out                                                                                                                   |
| R9   | #897   | The [guard test](#guard-test)                                                                                                                                                                                              |

## Changing the list

A new page or answer needs a row here, with its type, and an entry in the contract. The guard test and the signed-in and signed-out comparison must pass. If an answer changes with the reader, it cannot be listed, even with the private parts removed in the browser.
