# DRep profile Notes (#345)

| ID | Contract | Verification |
| --- | --- | --- |
| R1 | The session-only API classifies the reader and supplies edit dates, totals and chart figures for that DRep and audience. | `backend/test/profile-notes.e2e-spec.ts` |
| R2 | The profile route has a query-free canonical and public server-rendered cards. It never passes a wallet identifier or session to the server-rendered read. | `frontend/src/tests/app/drepProfileRoutes.test.tsx`, `frontend/src/tests/profileNotesRequest.test.ts`, `frontend/scripts/test-profile-browser.mjs` |
| R3 | The URL restores cumulative cursor pages. Show older notes appends without adding history, announces the addition and focuses the first new card. | `frontend/src/tests/profileNotesRequest.test.ts`, `frontend/src/tests/components/ProfileNotesTab.test.tsx`, `frontend/cypress/fixturesBrowser/profileFrame.cy.ts` |
| R4 | Cards show safe excerpts, dates, links, counts, tags and restricted badges; copy and Sign in reflect the server's reader category. | `frontend/src/tests/components/ProfileNotesTab.test.tsx` |
| R5 | About notes opens from the keyboard and always starts closed; chart figures are rendered as localized text as well as decorative CSS. | `frontend/src/tests/components/ProfileNotesTab.test.tsx` |
| R6 | The side column follows the list below 1024 px, holds at the top or bottom edge on desktop, and cannot overlap the footer or change reading order. | `frontend/cypress/fixturesBrowser/profileFrame.cy.ts` |

## Public discovery and audience

The Notes list is `/[locale]/dreps/[drepid]/notes`. Its canonical uses the
confirmed public DRep ID on the configured public origin without `?page=`;
links stay within the active locale and network. The server renders only an
anonymous, uncached read. A signed-in browser makes its own session-cookie
request after hydration. Restricted cards and counts never enter the initial
HTML, route payload or metadata. The tab does not find or list another DRep's
notes. The public opening remains available without JavaScript and paging uses
real links, including the cumulative `?page=` value. The server seeds at most 20
pages (`SERVER_NOTES_PAGES`, 200 notes) into one HTML response, because each
page is its own API read; with JavaScript the browser continues to a deeper
`?page=` value.

`/dreps/[drepid]/notes/[noteid]` is reserved for #347. Only a public published
note should be an indexable detail address; an unavailable or restricted note
must not supply a title or excerpt in metadata or a sitemap entry. No Notes
URLs were added to the bounded public sitemap inventory. The existing global
`/dreps/notes` feed and its footer discovery link are unchanged; its redesign
is #408. Writing stays under `/dreps/workflow/notes/`.

The separate English messages at `frontend/messages/profile-notes.en.json`
keep new Notes strings separate from the completed shared catalog until #354
translates them. The active reader's locale still determines dates and numbers.
Owner controls, the full state design and the note detail page belong to #346
and #347. The card consumes the API's plain-text excerpt; the Markdown renderer
for note bodies and responses remains #344.

The [merged Notes specification](../specs/ui-ux/08-notes-and-publishing.md)
is the design reference. The Penpot token available at implementation time was
resolved as anonymous by the API, which denied board reads. Board parity is not
verified by the code or browser checks.

## Local verification

- Backend: point `NOTES_TEST_DATABASE_URL` at disposable PostgreSQL and run
  `pnpm test:e2e --maxWorkers=1 test/profile-notes.e2e-spec.ts test/note-access.e2e-spec.ts`.
- Frontend: `pnpm test --maxWorkers=4`, `pnpm lint`, `pnpm typecheck`,
  `pnpm format` and `pnpm test:profile-browser`. The profile-browser suite builds
  the app, checks raw HTML before scripts run and runs Cypress against a local
  fixture service. Back from a note is exercised against its reserved URL, not
  a rendered note detail page.
- No change to migrations, secrets or deploy jobs. The existing manual
  `app-preview` job remains human-controlled when `DEPLOY_WEBSITE` is set;
  `production` is available only on `main` with deployment enabled. No remote
  pipeline is needed for local verification.
