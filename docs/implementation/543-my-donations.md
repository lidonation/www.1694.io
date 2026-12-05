# #543 — My donations

`/[locale]/my-donations` is a noindex route. The account menu and the page share a React Query key scoped to the signed-in stake address and local session generation. Menu opens do not trigger reads. Successful name changes invalidate the private read; after a successful removal the page also clears that card immediately while the refetch runs. `/donor-names/mine` returns the stored proof method only for names this wallet can still show.

The **Prove again** action requests a challenge for exactly the selected donation and the currently shown name source. It enters the shared signed-message dialog directly if the response still identifies the same source, otherwise refreshes the list. There is no wallet transaction. Removal still uses the shared confirmation dialog. English strings fall back until #545.

Run the focused Vitest suites for `MyDonations`, `WalletDropdown`, the naming dialogs, and the shell/bare-route registries. The donor API HTTP suite uses disposable PostgreSQL and Redis (`QUOTA_TEST_DB_URL`, `DONOR_NAMES_TEST_REDIS_URL`). For UI verification, build the Preview-configured frontend and run `scripts/test-feedback-browser.mjs` with `DEV_BROWSER_PRODUCTION=1`, `DEV_BROWSER_PATH=/en/my-donations` and `DEV_BROWSER_SPEC=cypress/dev/myDonations.cy.ts`. The six screenshots cover widths 375, 768 and 1280 in light and dark. Compare with the #490 native Penpot renders, revision 3303.

The branch includes the release version of the shared dialogs from !907. The routine Preview deployment and real-wallet smoke are not performed by this branch.
