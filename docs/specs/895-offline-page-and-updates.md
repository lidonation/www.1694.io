# Offline page, static files, offline banner and update prompt (#895)

Part of the "Progressive web app" milestone. Extends the service worker from
[web push notifications](769-web-push-notifications.md). Reopening visited pages offline is [#897](897-visited-pages-offline.md), which adds a separate cache for the public pages it lists. R4 below still holds for everything else.

## Requirements

- **R1** Production builds register `/push-worker.js` for every visitor once the page has loaded. Registering never asks for notification permission.
- **R2** There is one worker, at the same address and scope. Push, notification clicks and existing subscriptions keep working, and a registered worker without a subscription reads as not connected.
- **R3** A page navigation that fails because the network is unreachable gets the offline page, with a retry button, in all six languages. Any answer from the server, including `404` and `503`, passes through unchanged.
- **R4** Build files, fonts and icons are kept for use without a connection. API answers, page HTML, RSC responses and anything marked `private` or `no-store` are never kept.
- **R5** Caches carry the worker version in their name and hold a limited number of files. A new worker deletes this site's older caches when it takes over, not before, and leaves other caches alone.
- **R6** A banner shows while the browser is offline and goes away on reconnect. It blocks nothing.
- **R7** A new worker waits. "A new version is available" is shown, and the worker takes over and the page reloads only when the person agrees. Unsaved work is asked about first.
- **R8** The worker file changes with each release.

## Can a build file change under the same address?

Yes. `frontend/scripts/entrypoint.sh` replaces `__NEXT_PUBLIC_*__` tokens inside `/_next/static` when the container starts, after the file names were fixed. The network ID, network mode, transaction attribution and analytics settings are still inlined there, so a restart with another value changes a file and keeps its name.

Build files are therefore **not** served cache-first. The worker asks the network, which includes the browser's own HTTP cache, and uses its copy only when that fails. A copy can never hide a newer file.

## Design

- **Address**: `next.config.js` rewrites `/push-worker.js` to `/api/push-worker`, which fills two marks in `public/push-worker.js`: the version and the offline page. It is served `no-store`, so no CDN or browser cache can delay a release.
- **Version**: a hash of the release version, the build number, every `NEXT_PUBLIC_*` setting, the worker source and the offline page. Every pod of a deployment serves the same bytes.
- **Offline page**: one self-contained document inside the worker file, with its styles and all six languages. It needs no other file, and it cannot be missing or belong to another release than its worker. Were it fetched on install, a failed fetch during a rollout would fail the install, and connecting push would then wait forever. It is answered with `503`.
- **Its language**: the one in the address, then the saved preference, then the browser's, then English, like the bare-address redirect. It also follows the saved theme and text size.
- **Trying again**: the retry button, and by itself when the browser reports a connection again, like the browser's own error page.
- **Limit**: 200 files. A release has more than that, so past half the limit a file in use moves to the end, and files from pages opened long ago are removed first.
- **Navigation preload** is on, so page requests do not wait for the worker to start.
- **Notices** use the shared `Alert`. They sit in a dock at the bottom edge with the transaction tracker, because pages with sticky tabs already use the top edge. The update prompt is hidden while offline: a reload would only show the offline page.
- **Several tabs**: only the tab where the person agrees reloads. Other tabs keep their prompt, which then only reloads.
- **Slow changes**: while a page has requests under way, Chrome can take up to a minute to change workers. The page therefore reloads after 3 seconds at most. It gets the new release either way, because pages and build files come from the network, and the tab does not ask about the same version again.
- **Long visits**: in-app navigation does not make a browser look for a new worker, so returning to the tab does, at most once an hour.

## Limits kept

- People who already connected push get the prompt with this release, because their earlier worker is replaced like any other. Pages opened before it have no prompt and change over once their tabs close.
- During a rollout two pods may serve different versions, so a prompt can appear for the older one. The next check corrects it.
- Preview shows the prompt after every deployment.

## Test cases

| Requirement | Test                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------- |
| R1, R7      | `frontend/src/tests/lib/appWorker.test.ts`                                                  |
| R2          | `frontend/src/tests/hooks/browserPush.test.ts`, `frontend/src/tests/lib/pushWorker.test.ts` |
| R3, R4, R5  | `frontend/src/tests/lib/pushWorker.test.ts`                                                 |
| R3          | `frontend/src/tests/lib/offlinePage.test.ts`                                                |
| R6, R7      | `frontend/src/tests/components/AppNotices.test.tsx`                                         |
| R8          | `frontend/src/tests/lib/pushWorkerRoute.test.ts`                                            |
| R1 to R8    | `frontend/scripts/test-offline-browser.mjs`, against a production build                     |
