# Directory frame (#291)

Target: `release/2.0.0`. Implements the frame in [spec 05](../specs/ui-ux/05-drep-discovery.md), its URL-state decision in section 14 and the SEO directive on [#291](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/291).

## Contracts

- `parseDirectoryState` reads the eight existing URL parameters, accepts the supported enum values, takes the first repeated value and defaults invalid/non-positive/unsafe pages to 1. With no parameters, sort is `voting_power`, order is `desc`, and no filter is active. It never writes a URL or reads device storage.
- The server page validates its locale, reads the URL and fetches the public list with the same API parameter mapping and CIP-129 search normalization as the client. No request cookie or authorization header is forwarded. Fetches are uncached, bounded to five seconds and do not follow redirects. Invalid responses, missing API configuration, HTTP errors and outages return an unavailable seed, never a made-up empty list.
- Successful seeds initialize the existing query/table. The count uses that query's `totalItems`, not the number of rows on one page. Search takes precedence over the filtered form. A persistent polite atomic region also includes localized page, sort and filter context, so equal counts still change when the view changes. Transient loading has no noisy announcement.
- Query clients are provider-scoped, not module-scoped. The node-render regression proves one server request cannot reuse a previous request's names when its own source is unavailable.
- `publicRouteMetadata` is the shared public canonical policy entry point. It uses the documented production `https://www.1694.io` host ([edge migration](../edge-migration.md)), the validated locale and a code-owned route, never request headers or search parameters. Filtered views canonicalize to their locale's base directory. All six supported locale alternates are listed. No environment, robots endpoint or deployment settings are changed.
- The frame uses the shared Breadcrumbs, locale Link, focus ring and generated token roles. `title-xl` is the current name for the former `heading-1` role. Named slots are `governance-figures`, `discovery-toolbar` and `directory-results`; existing children remain until #292–294. The shared shell owns the only main landmark.

## Copy and boundaries

Title, lead and overview-link copy come from the saved Page 14 design generator (kept with the design audit, outside this repository), including its five translated design variants. Live Penpot reading timed out; parity with the current revision is not claimed. New count/context/metadata strings are in all six catalogs; new translated strings are draft copy pending #299's community review. English and German rendered HTML are checked, not native-speaker approval.

No table/card redesign, governance metric computation, toolbar redesign, profile-return scroll restoration, full error-state redesign or governance transaction is added. Shared `ListSort` also serves delegators and no longer restores the directory's saved sort there. Unused legacy filter/sort storage values are left untouched, but never read or written by directory controls. Account draft isolation still permits arbitrary public keys; its existing generic storage regression is unchanged.

The existing ancestor loading boundaries remain. Next streams completed server HTML beside loading fallbacks and uses its scripts to place the completed frame. The HTTP check removes scripts and scopes assertions to the completed frame; it does not claim JavaScript-disabled visual rendering. Browser checks verify the final one-H1 frame and working navigation.

## Verification

Use Node 26.13.1 and the pinned pnpm toolchain:

```sh
pnpm --dir frontend format
pnpm --dir frontend lint
pnpm --dir frontend typecheck
pnpm --dir frontend test --maxWorkers=6
pnpm --dir frontend build
pnpm --dir frontend test:directory-browser
```

The browser harness owns an ephemeral public API fixture and Next production build/server, parses script-stripped English/German responses (including failure after success), then runs the general directory navigation spec and the fixture-only URL/viewport/theme spec without retries. It tears down only its servers. Its seeded DRep is test data, not evidence about chain state. The standard navigation spec remains usable against deployed data; fixture-specific count cases live outside the normal e2e inventory and run only through this harness.

No manual CI job is run. The project has manual `app-preview` and `production` deployments; existing indexer deploy jobs are separate and unchanged. A human should verify live API configuration, deployed server fetch reachability, shared-URL behavior and final translations before release. Remote CI is not checked by this workflow.
