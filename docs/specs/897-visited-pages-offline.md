# Reopen visited public pages offline (#897)

Part of the "Progressive web app" milestone. It builds the [rules for data kept offline](896-offline-data-rules.md) on top of the [offline page and updates](895-offline-page-and-updates.md). Pages that a person chooses to keep are #898, and drafts are #899.

A person who has read a proposal, governance action, DRep or learn page can open it again without a connection, and sees when the copy was saved.

## Where each rule lives

| Rule ([#896](896-offline-data-rules.md))      | Code                                                                                                        |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| The list of pages, answers and ages (R1, R4)  | `backend/src/common/offline-allowlist.contract.ts`, read through `frontend/src/lib/offline/rules.ts`        |
| Saving and opening pages (R1, R3, R4)         | `frontend/public/push-worker.js`                                                                            |
| Saving and restoring answers (R1, R2, R3, R4) | `frontend/src/lib/offline/answers.ts`                                                                       |
| "Saved at" (R5)                               | `frontend/src/lib/offline/savedView.ts`, `components/offline/SavedCopyNotice.tsx`                           |
| Wiping, and the pending sign-out (R6)         | `frontend/src/lib/offline/wipe.ts`, `frontend/src/lib/offline/store.ts`, `frontend/src/auth/authService.ts` |
| Actions wait for a connection (R8)            | `components/offline/OnlineOnly.tsx`                                                                         |
| Guard test (R9)                               | `backend/src/common/offline-allowlist.spec.ts`                                                              |

## How a page is saved

1. A listed page renders `<OfflineCopy>` once its main content was found. An error page, a "not found" page and a prefetch never do.
2. When it has loaded, `<OfflineCopy>` tells the worker the address, with the build files the tab has loaded.
3. The worker asks for the page **again, without cookies**. It saves it only when it is a whole `200` page that holds the marker and belongs to the worker's own release, and only together with every build file it needs.

**Why it is asked for again.** A service worker cannot see whether an answer set a cookie, and an in-app visit loads page data for the current screen only, which cannot open the page by itself. One cookie-free document covers both, and nothing personal can be in it. The cost is one more page render per visit, at most once a minute for each page in a browser.

**Page data (RSC) is not saved apart.** The document already holds its own. When Next.js cannot fetch page data for an in-app link, it loads the document, and the worker answers with the saved one.

**A page that is gone.** When an address answers `404` or `410`, the worker deletes its copy. A gone DRep tab makes it ask for Profile again, and Profile is deleted only when it is gone too. A "not found" page reached through an in-app link arrives as `200`, so `<OfflineGone>` on it asks the worker to check. A proposal answer that says `not-found` is deleted too.

**One release at a time.** Every page names its release and build in its head, and the worker refuses a page of any other. Other settings are not compared, because a page made at build time leaves out some that others carry. Saved pages and their files have a cache of their own, named after the worker version and dropped when a new worker takes over. If a release has removed a file that an open page still needs, the worker hands out the saved one.

## Opening a saved page

- The worker writes the saved time on `<html>`. When figures are too old, it adds `data-saved-old`.
- `offline.css` then hides everything in the page **except** what is marked `data-offline-text`. A new figure that nobody marked is hidden, not shown. The rule works before any script runs, so an old figure is never painted.
- A page with no marked text is not opened once its figures are too old. The offline page is shown instead.
- An action that is enacted, expired or dropped, and not stale, keeps its figures as long as text. So does the result of a closed poll.
- **A DRep tab that is never saved opens the Profile tab.** Links to a DRep open the Timeline tab, so visiting any tab also saves Profile.

## Answers

- The network is always asked first. A saved answer is used only when the request got no answer at all. A `503` from the server stands.
- Listed routes are asked for without cookies everywhere on the site, not only on the listed pages.
- A figure older than 24 hours is not restored, except inside a saved page, which hides it.
- Reads and sends now fail without a connection instead of waiting. A waiting send would have gone out by itself on reconnect, and a waiting read showed a loading state without an end.

## Coming back online

On reconnect, when a saved page opens, or with the "Update" button, the site is tried first. If it answers, the page and its data are read again in place. The label goes, and actions return, only when each part has been read again.

## Limits kept

- Deadlines hide proposal figures early only for governance actions. A proposal's record does not carry the closing time of its poll, so its figures are hidden after 24 hours.
- The votes tab of a DRep shows only the DRep's name once it is older than 24 hours.
- If a browser has no `navigator.locks`, a sign-in in one tab and an old sign-out in another are not ordered.
- Where storage is blocked, such as some private windows, nothing is saved, and signing out in one tab does not end the sign-in in others until their next check.

## Test cases

| Requirement                | Test                                                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| R1, R3, R4, R6             | `frontend/src/tests/lib/savedPages.test.ts`                                                                              |
| R1, R2, R3, R4, R6, R8     | `frontend/src/tests/lib/savedAnswers.test.tsx`                                                                           |
| R5, R8                     | `frontend/src/tests/components/offline/SavedCopy.test.tsx`                                                               |
| R6                         | `frontend/src/tests/auth/savedDataWipe.test.tsx`                                                                         |
| R9                         | `backend/src/common/offline-allowlist.spec.ts`                                                                           |
| R1 to R5, R8, and releases | `pnpm test:saved-pages-browser`: real Chrome against a production build. Like `test:offline-browser`, it is not a CI job |
