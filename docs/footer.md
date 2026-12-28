# Shared footer

The locale `AppShell` owns one footer on every page. `Footer` uses the shared
`Container`, fixed dark semantic roles and the stacked Ledger logo. The layout
has a full-width logo block and two link columns below 768 px; from 768 px it
has four equal blocks. The container caps at 1440 px with four 360 px tracks.
At a 1536 px viewport this cap is reached with overlay scrollbars; classic
scrollbars reduce
the available content width while preserving the four equal tracks. The
closing line spans the container below its rule: the independence statement,
and across from it the release and build. They wrap to two lines when they do
not fit side by side.

The release is the one deployed, such as `v2.54.0`, and the build is the GitLab
pipeline that deployed it. Both deploy jobs set them on every deploy, through
`ci/resolve-release-version.sh` and the frontend ConfigMap, so every deploy
rolls the frontend pods, including one that only changed the API. The image
cannot carry the release itself, because the tag is made while the image builds.
On Preview, a `dev` deploy shows the last release that `dev` contains. A local
run without the two settings shows no release.

Internal destinations live in `frontend/src/components/layout/footer.ts` and
reuse the header destinations where applicable. `@/navigation` supplies locale
prefixes. External destinations are fixed there, except GovTool, which comes from
`externalUrl('govtoolHome')` in `frontend/src/lib/external/urls.ts` for the
configured network (see [external handoffs](specs/external-handoffs.md)). External
links carry `target="_blank"`, `rel="noopener noreferrer"` and a decorative arrow.

All footer copy is in the six message files under `footer`. English closing
copy is from the current Shell board: "An independent public record. Not
affiliated with GovTool." Other languages are draft translations for community
review. Labels for off-chain proposals and on-chain actions are distinct from
the shorter header labels. There is no Constitution or legacy `/proposals` link.

## Notes release gate

`NOTES_FOOTER_ENABLED` is the single enablement switch. It remains false until
both the permission-safe feed in #338 and the reader-journey validation in #410
land. Notes goes between CIP-1694 and MBOs & Groups. The header's
Explore menu and the phone menu follow the same switch, so none of them may link
Notes around it. The gate regression in `footerContract.test.ts` must be
updated in the enabling change after those prerequisites are verified; retain
the six-language on/off behavior tests in `Footer.test.tsx`.

## Local verification

From `frontend`, run `pnpm test --maxWorkers=6`, `pnpm typecheck`, `pnpm lint`,
`pnpm format` and the production browser runner documented in
[the frontend README](../frontend/README.md#production-browser-tests-ci-job-ui-chrome-tests).
The retired `cypress/e2e/Footer/footer.cy.ts` covered all six locales, 375/768/1280/1536 px,
both themes, footer-local overflow, equal tracks, logo ordering, the 1440 px
content cap at 1600 px, scrollbar-aware content at 1536 px, a full-width closing
line, text fit, 44 px links, visible focus and measured text contrast of at
least 4.5:1. Keep the existing theme regression tied to the independent-record
line rather than the removed legacy copyright. Browser tests use fixtures;
no chain access, backend, wallet or deployment is required.

The existing directory table/background can overflow the viewport independently
of the footer. The footer spec checks its own content bounds, not unrelated
legacy page layout. Directory redesign remains outside #259.
