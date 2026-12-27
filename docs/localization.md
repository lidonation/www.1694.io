# Localization foundation

[Issue #251](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/251)
implements the routing and message foundation for release 2.0. The governing
requirements are [redesign brief section 7](specs/ui-ux/01-redesign-brief.md#7-coverage-matrix)
and [language precedence](specs/ui-ux/04-wallet-and-ownership.md#153-theme-and-language-one-setting-two-places).

## Routing and storage contract

`frontend/src/constants/locales.ts` owns `en`, `de`, `ja`, `sw`, `zh` and `vi`.
The shared `src/i18n/routing.ts` config feeds both next-intl navigation and the
Next proxy. Locale prefixes stay unchanged and always win. Locale detection and
locale cookies are disabled in next-intl, including its navigation helpers.

A known bare page address receives a small, private, noncached language chooser
from `src/proxy.js`. When the English page is public and indexable, the 200 GET
response carries `<link rel="canonical">` to that page and no noindex, so links to
bare addresses count for it. `indexableBareRoutes` in `src/i18n/bareRoutes.ts`
lists those pages. The canonical drops the query and uses the page's own form of a
DRep or proposal ID. Lists where the query selects other content stay noindex when
they have one, apart from campaign tags such as `utm_source`. Every other bare page
keeps both `X-Robots-Tag: noindex, follow` and
`<meta name="robots" content="noindex, follow">`.
HEAD has the same status and headers without a body. This applies to root as well
as deep paths, equally for browsers and crawlers: no User-Agent sniffing or
Accept-Language negotiation. Cookies (including `NEXT_LOCALE`) are ignored and
no language cookie is written. English is the server/no-JavaScript default.

Its inline browser script chooses the language before loading an application page:

1. An explicit supported locale segment is left alone.
2. Otherwise read `language` from `{ "v": 1, "language": "sw" }` in the existing
   `1694.preferences` local storage entry.
3. Otherwise use `navigator.language` when its base language is supported.
4. Otherwise use English.

The redirect uses `location.replace`, retaining the path, query and fragment.
The path is never stripped to manufacture a valid destination. Prefix matching
is by whole segment, so `/enough` is not English; it is a missing route.
Storage denial, malformed JSON, unsupported stored values and other versions do
not prevent the browser/default fallback. No local preference is sent to the
server. APIs and asset requests bypass localization.

Without JavaScript, the chooser offers a normal link to the same path and query
in English. A fragment is not sent over HTTP; the browser script preserves it.
This is deliberately a browser redirect, not an HTTP redirect: the server cannot
read local storage. The shared [preferences store](implementation/323-site-preferences.md) owns all
seven validated fields and the header language writer. It preserves recognized
sibling choices and discards unknown data when writing. The redirect foundation
only reads the language field; controls use `setPreference` rather than writing
local storage directly. The Preferences dialog remains #325.

### Missing routes and maintenance (#429)

Before producing a chooser, `src/i18n/bareRoutes.ts` matches the decoded path
against actual production page route shapes. Unknown shapes return **404** with
noindex headers/HTML, an English heading and a normal home link, no redirect and
no script. They never turn into homepage redirects or successful chooser pages.
Malformed encoded segments and encoded separators do not match. Production-only
checks exclude `page.dev.tsx` routes and the intentional missing-route catch-all.
Add/remove a pattern when adding/removing a production page; the filesystem-parity
unit test fails if the registry drifts. Dynamic parameters match one nonempty
segment, not arbitrary trailing paths.

Bare DRep document routes also reuse the existing public-profile guard, run on
the same English address the chooser links to (path segments are not decoded
for it), so a bare profile and its `/en/` address share one status: invalid
or absent credentials return 404, upstream uncertainty returns 503 with Retry-After,
and neither becomes a chooser. No cookie, authorization or other visitor header
is forwarded to that public lookup. As for localized profiles, client prefetches
skip the existence read. Other dynamic entities retain their localized page's
existing entity validation after language selection; route recognition is not
proof that a database record exists.
Localized page handling, direct URLs, legacy localized page redirects, assets
and APIs are otherwise unchanged. This does not add sitemap policy,
change locale precedence, make unfinished routes available, or alter deployment.

After deployment, check GET and HEAD for `/`, `/dreps/list?search=a%26b`,
`/learn/cip-1694`, `/release-audit-does-not-exist`, `/enough` and
`/dreps/invalid-id`, with and without `NEXT_LOCALE=sw` and
`Accept-Language: ja-JP`. Valid bare routes must be 200/no-store, with a canonical
to the English page when it is public and noindex when it is not;
missing routes 404/noindex, no Location or Set-Cookie. Then check each explicit
locale directly and a JS visit with a stored language plus query/fragment.
A no-JavaScript visit must expose the same-path English link. Run the locale
Cypress spec below against the production build. Do not block crawling of the
chooser in robots.txt: crawlers need to see its canonical or noindex signal.

## Messages

English is the source at `frontend/messages/en.json`. All six catalogs have
`shell`, `home`, `learn`, `system` and `common` namespaces. `Index.title` remains
for compatibility. Add keys to English and all five translations together.
The initial translations are drafts, not native-speaker sign-offs.

Every build that adds message keys must add them to **all six catalogs in the
same merge request**, with AI drafts using the glossary. English placeholders
are not translations. Native speakers correct and approve drafts in self-hosted
Weblate; passing tests do not confer language approval.

### Glossary and catalog debt

`frontend/messages/glossary/<locale>.csv` is the shared test/Weblate glossary,
with the UTF-8 CSV columns `source`, `target`, `explanation`. Every locale has the
same unique English sources. Targets use the established profile, directory and
voter terms first, with governance-reference terms where those have no equivalent.
The English explanation distinguishes similar governance concepts for reviewers.
Use standard CSV quoting for commas, embedded quotes and newlines. Weblate
imports these CSV files as its glossary component (#461), so they stay CSV.

When an English message equals a glossary source, its translation must equal
that locale's target. This is strict in `governanceReference`, `preferences` and
all namespaces introduced after #459. The frozen legacy namespace list in
`messages.test.tsx` is not an invitation to add namespaces or new debt.

Two JSON baselines map each translated locale to sorted, unique dotted keys:

- `known-english.json`: existing values identical to English, excluding narrow
  whole-value protocol/brand invariants and placeholder/quotation-only messages.
- `known-glossary-drift.json`: existing mismatches in older namespaces only.
  Older home/Learn/directory/profile corrections remain their own tickets.

Both lists **may only shrink**. Translating or aligning an entry may leave its
key in the baseline: stale entries do not fail catalog tests, and the message
suite prints a warning naming them. A stale key still exempts its message, so a
later revert to English would pass; prune it soon. This applies to merge requests and direct branch pushes,
including `release/2.0.0`; there is no branch-specific stale-entry release gate.
Tests still reject new untracked English copies, untracked glossary drift,
added/reintroduced baseline keys and ICU argument/tag mismatches. Strict/new
namespaces still cannot have glossary exceptions. The first baseline introduction
is bounded by the target-base catalogs.

Developers can remove stale entries from both files whenever convenient:

```sh
cd frontend
pnpm i18n:prune-baselines
pnpm test src/tests/i18n/catalogGuards.test.ts src/tests/i18n/messages.test.tsx src/tests/i18n/pruneBaselines.test.ts
```

The command uses the same English-copy and glossary rules as the tests, removes
only stale keys, preserves all five locale sets and sorted keys, and leaves
catalogs untouched. A second run changes nothing. Review and commit the two
baseline diffs on a normal developer branch. Do not regenerate baselines or add
exceptions to make tests pass; pruning does not bless untracked debt.

The monotonic test reads Git history locally, without network requests. GitLab
frontend jobs use `GIT_DEPTH: "0"`. MR checks use
`CI_MERGE_REQUEST_DIFF_BASE_SHA`; branch checks use `CI_COMMIT_BEFORE_SHA` when
nonzero. Without a previous SHA, `dev` and the default branch compare with their
first parent. First feature pushes and local runs compare with the merge base
with `origin/dev`. CI fetches that ref when needed; locally, fetch `dev` before
testing. Set `CATALOG_BASE_REF` to compare a different target. Missing history/ref
is a failure, not an exemption. Preserve both baseline
files even when empty so an emptied list cannot silently reset its history.

#459 drafts all 37 Preferences keys in de/ja/sw/zh/vi (UTC is invariant).
The reference Yes/No/did-not-vote labels follow `profilePublic`. DReps remains
the protocol abbreviation in German and Swahili, matching their directory.
Swahili Stake pools and Swahili/Vietnamese Hard fork receive translated drafts;
reviewers should verify these in Weblate. No community approval is implied.

`getLocaleMessages` recursively overlays translations on English. A missing,
empty or structurally incompatible translated leaf uses the English text and
warns once per locale/key in development, with no production warning. Server
configuration and the client provider share this behavior. An unexpected key or
formatting error produces a human-readable unavailable message, never a raw key.
ICU interpolation happens after the catalog merge.

New screens use `useTranslations` or server `getTranslations` with a namespace.
Existing screens keep their hardcoded English until their redesign. Do not put
DRep-authored text or CIP content through the message translator.

## Community translation

Decided on 30 November 2026 after the
[#336 design review](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/336):
AI drafts every new string when its screen is built, and the community corrects
and approves translations in self-hosted Weblate. Translators follow
[`translating.md`](translating.md).

**Where.** Project **1694.io** at <https://translate.2lovelaces.com/projects/1694-io/>:

| Component | Files                                      | Notes                                                                                                                             |
| --------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Interface | `frontend/messages/*.json`, base `en.json` | JSON nested structure; two-space indent, key order kept, final newline, as Prettier writes them. English is read-only in Weblate. |
| Glossary  | `frontend/messages/glossary/*.csv`         | Shown beside every string that contains a term. Shares the Interface repository.                                                  |

`known-english.json` and `known-glossary-drift.json` are not translation files;
the component's language filter skips them.

**English changes only in code.** Add or change English keys in a merge request
with their AI drafts, as above. Weblate never edits `en.json`.

**Repository to Weblate.** A push webhook on this project calls
`https://translate.2lovelaces.com/hooks/gitlab/`. When a merge lands on
`dev`, Weblate pulls it within minutes; new keys arrive with their
drafts as translated but not approved.

**Weblate to repository.** The GitLab user `weblate` (Developer on this project
only) pushes to `weblate/messages` and opens or updates one merge request into
`dev`. The "Squash Git commits" add-on makes one commit per language,
with messages such as "Translate German (Weblate)". A maintainer merges after
CI passes; the merge request goes through the same formatting, lint and message
tests as any other.

**Catalog-only corrections are allowed.** Weblate writes the six catalogs, not
`known-english.json` or `known-glossary-drift.json`. Translating tracked English
debt or aligning a legacy glossary term passes the catalog tests without editing
those baselines. Stale keys can be pruned later by a developer using
`pnpm i18n:prune-baselines` as above. Do not add cleanup commits to
`weblate/messages`: Weblate rebases and force-pushes that branch, discarding them.
New untracked debt and growing baselines still fail.

**Review.** Reviews are on. Anyone signed in can translate and suggest; the
reviewer group for each language
([UI Build 8.42](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/462))
approves. "Approved" in Weblate is the record of native-speaker review, with
who approved what and when. The `icu-message-format` check runs on every string
and is enforced: a broken plural or placeholder is stored as "needs editing",
never as translated or approved.

**Reviewers.** Darlington names one native-speaker reviewer per language; they
cover every translation phase. Who they are and when they got rights is
recorded in one place,
[`frontend/scripts/weblate/reviewers.json`](../frontend/scripts/weblate/reviewers.json)
(`reviewer` is the Weblate username, `rightsGiven` the date). Each language has
a project team **Review &lt;Language&gt;** holding only the _Review strings_ role,
limited to that language and project `1694-io`. To add a reviewer once they
have registered and accepted the contributor agreement:

1. Fill in their row in `reviewers.json` and merge it.
2. A Weblate administrator runs, with an admin API token:

   ```bash
   cd frontend
   WEBLATE_TOKEN=… pnpm weblate:reviewers --apply
   ```

   This creates or repairs the six teams, adds each listed reviewer and removes
   anyone the register does not list. It then checks, from Weblate's groups
   and roles, that every listed reviewer can approve their own language and no
   other: membership of the all-language project **Review** team (kept for
   maintainers), a superuser account or a review permission granted to every
   signed-in user each fail the check, and so does translation review being
   switched off for the project. Without `--apply` it only checks;
   `--require-complete` also fails while any language is still pending.
   `WEBLATE_API_URL` defaults to `https://translate.2lovelaces.com/api/`.

3. Through Darlington, send them the reviewer section of
   [`translating.md`](translating.md#becoming-a-reviewer) and its list of
   strings to read with particular care.

Source review is off, so the English reviewer can approve English only after a
maintainer turns on **Enable source reviews** for the project; until then the
check reports it as a note rather than a failure.

**This replaces the 21 November rule** of one reviewer merge request per
language with screenshots in its description
([UI Build 5.12](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/286)).
Weblate's merge request carries the corrections, the approval record replaces
the reviewer line, and
[UI Build 8.43](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/463)
puts the screenshots into Weblate.

**Conflicts.** Weblate commits pending translations before it pulls, so a merge
request that edits a translated catalog while Weblate holds unpushed changes can
conflict. Prefer correcting existing translations in Weblate; when a code merge
request must touch a translated value, merge Weblate's open merge request
first.

## Formatting

The request config and `IntlProvider` supply the same named `intlFormats`.
Use next-intl `useFormatter()` in client components or `getFormatter()` on the
server. Non-React code can use `createLocaleFormatters(locale)`.

```ts
const format = createLocaleFormatters(locale);
format.number(1234.56, "decimal");
format.dateTime(date, "date");
formatAda(format, 5_214_880_112, { compact: true }); // English: ₳ 5.21B
formatAda(format, 212_460_000, { compact: true }); // English: ₳ 212.46M
formatAda(format, amount); // Full, with two fraction digits
```

`formatAda` prefixes the ada sign with a nonbreaking space and delegates the
number, decimal separators and compact units to next-intl. Japanese and Chinese
use their own compact units rather than English M/B suffixes. UTC is the shared
initial date time zone to avoid server/client host-zone differences.

Preference-sensitive displays use `AdaAmount`, `DateValue` and `TimeOfDay` from
`components/formatting/Values`. Their pure functions in `lib/valueFormatters.ts`
take the active locale and the corresponding store preference explicitly. Lists
follow the choice, headlines stay compact and signing is always full with up to
six decimals. Exact values use focusable SDK tooltips. Dates retain ISO datetime
and chain epochs; relative labels update each minute without live announcements.
See [#326's contract and legacy-call inventory](implementation/326-shared-formatters.md).

## Local checks

Run from `frontend/` with the pinned Node and pnpm versions:

```sh
pnpm format
pnpm lint
pnpm typecheck
pnpm test --maxWorkers=6
pnpm build
pnpm start --port 3000
# In a second terminal:
pnpm exec cypress run --config baseUrl=http://localhost:3000,video=false,retries=0 \
  --spec cypress/e2e/Locales/locales.cy.ts
```

Vitest tests check key parity (including missing and extra paths), fallback,
server/client configuration, routing precedence, cookies and compact formatting.
The locale Cypress spec checks all six document languages against the built site.
Cypress runs in one browser; cloud parallelization is not required.

## Running-site screenshots in Weblate

[#463](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/463)
provides a manual `weblate_screenshots` job. Use **Run pipeline** for the
protected `main` branch, then play the job. The job builds its own
frontend and is not offered on pushes or merge requests. Use it after a screen
change. It uses fixture data, not a real wallet or
production API. It does not deploy the site or approve translations.

Run it soon after a release. The job captures `main`, but Weblate reads its
English strings from `dev`. If `dev` has since dropped a string that a captured
screen shows, the upload stops with `Missing English Weblate context` before it
changes anything in Weblate. Release `dev` to `main`, then run the job again.

The job captures English at 375 and 1280 px through the existing profile,
directory, Timeline and Votes browser runners. Profile locale and wallet-message
journeys are reused. Component-state fixtures cover less common reference-card,
rationale, tally and Preferences states using the running components. Screenshots
of the component-state fixtures are explicitly named `reference-*` or
`preferences-*`; they are not claims about live chain data or a deployed layout.

A capture-only alias around next-intl's formatter records dotted keys and formatted
output in the browser and server. Before each capture navigation the server
registry is cleared. The capture helper includes only recorded output present in
exposed page content or the accessible labels/descriptions of visible controls.
Scrollable Preferences states have separate top/bottom captures. A normal build
has no alias, recorder or capture route; `test:capture-production` inspects its
actual server and browser chunks and its route manifest.

### Local capture

From `frontend`, with the pinned Node/pnpm versions and Chrome available:

```sh
CYPRESS_BROWSER=chrome CHROME_BIN=/usr/bin/google-chrome pnpm capture:weblate
pnpm build
pnpm test:capture-production
```

The first command replaces `weblate-captures/` with PNGs and a v1 manifest. It runs
serially because the fixture builds share `.next` and embed their own API port.
Each state needs both widths, every captured key must exist in English, Timeline
must be represented, and every `governanceReference` and `preferences` key needs
coverage at each width. Missing coverage fails before upload. Extend the fixture
specs in each later phase's translation ticket; do not generate catalog-only
pictures or exempt keys to make the gate pass.

### Weblate setup and upload

[#461](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/461) owns
the self-hosted component. It must support the Weblate 2026.10 unit screenshot API.
A maintainer configures these project CI variables, with no secret values in Git:

- `WEBLATE_API_URL`: HTTPS API root, including its `/api/` suffix. The CI job
  defaults to `https://translate.2lovelaces.com/api/`.
- `WEBLATE_TOKEN`: **masked and protected**, with screenshot add/edit permissions
  on the Interface component's English translation. Do not use a site-admin token.
- `WEBLATE_PROJECT` (default `1694-io`) and `WEBLATE_COMPONENT` (default `interface`):
  the slugs chosen in #461, not the display names.

The CI job removes the token from every step except the upload, including
dependency installs, so third-party install scripts never see it. For a local upload, supply
those variables through your authorized secret manager, then run:

```sh
pnpm upload:weblate
```

The uploader pages through English units and component screenshots, matches exact
dotted JSON contexts, and preflights every key, filename and image before writing.
It creates screenshots with `POST /api/screenshots/`, replaces an existing image
with `POST /api/screenshots/<id>/file/`, and associates units with
`POST /api/units/<id>/screenshots/`. It removes obsolete associations from those
same managed screenshots. A same-name image in another language is untouched;
duplicate names in English fail safely. Do not run two local uploaders at once.
The CI resource group serializes its upload runs, and a started job is
non-interruptible under automatic cancellation.

Weblate limits each API user to 5,000 requests per hour by default, and a first
upload links every captured key (about 8,000 requests for the current manifest).
When Weblate answers 429 the uploader waits for its `Retry-After` window and
retries, for at most 75 minutes in total, so the job allows two hours. Pages are
listed 1,000 at a time. An instance administrator can raise the limit for the
screenshot account with `API_RATELIMIT_USER_OVERRIDES` instead.

An HTTP failure may leave part of the run updated. Rerun the same manifest to
converge without adding copies. The uploader does not delete screenshots for
states removed from a later manifest, or unrelated manually added screenshots.

After the first real upload, a maintainer checks a Timeline string at both widths
in the translator view, runs the job again and checks that screenshot IDs/counts
remain stable. Capture artefacts expire after a week in GitLab. Native-language
approval and the #461 trial are not inferred from screenshots or passing tests.
