# 🚀 Frontend setup

## Table of content:

- [Introduction](#introduction)
- [Prerequisites](#prerequisites)
- [Running locally](#running-locally)
- [Testing](#testing)
- [Running using docker compose](#running-using-docker-compose)
- [Directory structure](#directory-structure)

## Introduction

This document contains instructions for setting up and running the frontend part of the application. The frontend is developed using [Next.js](https://nextjs.org/).

## Prerequisites

Before starting, please ensure you have the following:

- Node **26.13.1 LTS** and pnpm **12.21.0** (`npm install -g pnpm@12.21.0`). Install with `pnpm install --frozen-lockfile`; do not create a second package-manager lockfile. Dependency build scripts run only for packages approved under `allowBuilds` in `pnpm-workspace.yaml`.
- See [release 2 upgrade notes](../docs/dependency-upgrades-2.0.md) for the compiler compatibility exception, strict lint patterns and verification commands.
- Docker and Docker Compose installed (for Docker environment) - [Download link](https://docs.docker.com/get-started/)

## Running locally

Follow these steps to set up and run your Next.js project in development mode on your local machine. Development mode provides features like hot code reloading and detailed error reporting that are invaluable during development.

1. **Navigate to the frontend directory:**

   - Open a terminal and change your current directory to the frontend part of your application using `cd frontend`.

2. **Install dependencies:**

   - Next.js projects have dependencies that need to be installed before you can start development. Install them with pnpm: `pnpm install`. This command reads the `package.json` file in your project directory and installs all the required packages listed under dependencies and devDependencies.

3. **Configure environment variables:**

   - Create a `.env` file in the root of your frontend directory. This file should contain all the necessary environment configurations for your project. Use the `.env.example` as a template if your project includes one.

   - `NEXT_PUBLIC_` **Prefix**: In Next.js, any environment variable that should be exposed to the browser side of the application must be prefixed with NEXT*PUBLIC*. This prefix tells Next.js to include the variable in the JavaScript bundle sent to the browser. Without this prefix, environment variables are only available in the Node.js environment, meaning they can't be accessed from client-side code.

   - For this Next.js project, you should at least configure the following variable:
     - `NEXT_PUBLIC_BASE_URL_API`: This is used in Next.js applications to specify the base URL of the API that the frontend application should communicate with

4. **Start the frontend in development mode:**

   - With the dependencies installed, you can now start the Next.js application in development mode. Development mode enables features like hot reloading, which automatically updates your application as you make changes to the code: `pnpm dev`
   - This command starts the Next.js development server. You'll see output in the terminal indicating the server is running, typically along with the URL where you can view your application, usually `http://localhost:3000`.
   - Once the development server is running, open a web browser and go to `http://localhost:3000`. You should see your Next.js application running. Any changes you make to your React components will automatically refresh the page.

5. **Start the frontend in production mode (Optional):**

   - If you need to simulate a production environment on your local machine, you can build and start your Next.js application in production mode. This mode includes optimizations like minification, asset optimization, server-side rendering, and static site generation, depending on your application's configuration. Running in production mode is an excellent way to test the performance and behavior of your application before deploying it.
   - Building the Application for Production:
     - First, build your Next.js application by running: `pnpm build`. This command prepares your application for production by compiling and optimizing it. The output is stored in the `.next` directory, containing the production build artifacts.
     - Starting the Application in Production Mode: Once the build is complete, you can serve your application in production mode using `pnpm start`.
     - This step is optional and primarily for pre-deployment testing. For actual deployments, consider using a hosting solution or server environment tailored for Next.js applications.

## Testing

For maintaining high code quality and ensuring that new changes do not break existing functionality, our Next.js project uses Vitest with jsdom as the testing framework. `vitest.config.mts` holds the `@/` alias, the test doubles and the setup file (`src/tests/setup.ts`), which follows the ui-sdk agent skill's test setup: jest-dom matchers, ui-sdk strict mode, jsdom stubs and cleanup. Import `describe`, `test`, `expect` and `vi` from `vitest`; no test globals are injected.

### Test Structure

The tests are organized within the `src/tests` directory and are structured to reflect the components and utilities of the project:

- `components`: Contains test files for Next.js components. Each component has a corresponding `.test.js` file that contains tests specific to that component's functionality.

- `utils`: Includes test files for utility functions used throughout the application. Each utility function has a corresponding `.test.js` file.

### Running Tests

To run the tests, we have a script defined in `package.json`. You can execute the tests by running the following command in your terminal: `pnpm test` (`pnpm test:cov` adds coverage)

From the repository root, run the same frontend checks as CI:

```sh
CYPRESS_INSTALL_BINARY=0 pnpm --dir frontend install --frozen-lockfile
pnpm --dir frontend format
pnpm --dir frontend lint
pnpm --dir frontend typecheck
pnpm --dir frontend test:notification-bundle
pnpm --dir frontend test:agent-tools-bundle
pnpm --dir frontend test:entity-network-bundle
pnpm --dir frontend test --maxWorkers=2
```

GitLab's required `test_frontend_unit` job runs three disjoint Vitest shards,
with two workers per shard to stay within the runner CPU cap. It runs the
same suite as the local command, without skipping any files:

```sh
pnpm --dir frontend test --maxWorkers=2 --shard="${CI_NODE_INDEX:?}/${CI_NODE_TOTAL:?}"
```

`test_frontend` runs formatting, lint, type checks and the notification and
agent tools bundle guards in merge request pipelines
and non-`main` push pipelines, subject to the workflow rules. It runs from a fresh
clone without restoring a pnpm store and skips the Cypress desktop download.
Lint errors fail the job; warnings do not.
The unit and browser shards remain separate, required jobs with their own caches.
The offline guard for this job contract is `python3 ci/tests/frontend-checks.test.py`.

### Clean dependency preflight

Before submitting a dependency update, check the exact proposed commit in a
fresh checkout with no `frontend/node_modules`. Use the pinned Node and pnpm
versions above. Run this from the checkout root to reproduce the CI cold install
without modifying or relying on your normal pnpm store:

```sh
(
  set -eu
  store=$(mktemp -d)
  trap 'rm -rf -- "$store"' EXIT
  CYPRESS_INSTALL_BINARY=0 pnpm --dir frontend install --frozen-lockfile --store-dir "$store"
)
```

A successful warm install is not a substitute. For a `minimumReleaseAge`
rejection (pnpm 12's built-in 24-hour default; `pnpm-workspace.yaml` does not
override it), wait until **every** listed package (including optional platform
binaries) is eligible under the pinned pnpm policy and repeat the same cold
check. Do not exempt packages or regenerate the lockfile merely to get past the
age check. To compare with the normal cache, use another fresh checkout of the
same commit and run the frozen install against your normal store.

Before merging, check the latest MR pipeline for the proposed SHA: `test_frontend`,
all three `test_frontend_unit` shards and all four `ui-chrome-tests` shards must
have run and passed. Neither a green branch pipeline nor a skipped or missing
job is evidence. `allow_failure: false` alone does not enforce this at merge time;
see [the CI contract](../docs/specs/frontend-ci-checks.md#merge-gate-rollout) for
maintainer steps and the automated release back-merge constraint.

## Running using docker compose

Docker Compose facilitates the running of multi-container Docker applications. By using a `docker-compose.yaml` file, you can configure your application’s services, networks, and volumes in a single file, then start all services with a single command.

### Prerequisites:

- Docker and Docker Compose installed on your machine.
- Basic understanding of Docker and Docker Compose concepts.
- Familiarity with Next.js and its environment setup.

### Steps to run

1. **Locate the `docker-compose.yaml` File**

   - Ensure you are in the project's root directory, where your `docker-compose.yaml` file is located. This file is crucial for setting up your entire application environment, including the frontend Next.js service alongside Strapi backend service and PostgreSQL database. By defining these services, the `docker-compose.yaml` file facilitates an integrated environment where each component of the application—backend, database, and frontend—can operate cohesively

2. **Review and update the docker compose configuration**

   - Open your `docker-compose.yaml` file to review the configurations for the Next.js frontend service. The most crucial part for the frontend service configuration is the environment variable `NEXT_PUBLIC_BASE_URL_API`. This variable enables your Next.js application to communicate with the Strapi backend service.

3. **Environment variables:**

   - For a Next.js application, environment variables can be crucial for defining API endpoints or other runtime configurations.

   - Specify any necessary environment variables within the Docker Compose file under the environment section for the frontend service or through an `.env` file referenced in the compose file. This includes any API URLs or keys that your Next.js application requires.

4. **Starting the services**

   - From the terminal, run `docker-compose up` to start all services defined in the `docker-compose.yaml` file. If you prefer to run the services in the background, use `docker-compose up -d`.

5. **Accessing the Next.js application**

   - With the services up and running, you can access your Next.js application by navigating to `http://localhost:3000` (or another port if you've configured it differently) in your web browser. You'll see your Next.js frontend, now running in a containerized environment, possibly communicating with your backend API if configured.

### Shutting down services:

- To stop and remove all the running services, use `docker-compose down`. If you want to preserve the data in your volumes, make sure not to use the `-v` flag with this command.

By following these steps, you create a cohesive development environment where your Next.js frontend, Strapi backend, and PostgreSQL database (or any other services your application depends on) are all running in a controlled, Dockerized setting. This ensures consistency across development, testing, and production environments and simplifies the process of managing multi-component applications.

## Directory structure

The `frontend` folder of a Next.js project using App Router contains several important directories and files that structure the application. Here is an overview of some of the key components:

- **`messages/`**: Contains localization files, such as `en.json`, `de.json`, etc, for internationalization.
- **`public/`**: Holds static files, like images
- **`src/`**: The source directory, with:
  - **`app/`**: For Next.js pages and possibly layout components.
    - **`[locale]/`**: This is crucial for supporting multiple languages and locale switching in your Next.js project. This structure, aligns with Next.js's internationalized routing capabilities, allowing you to create localized versions of your pages and layouts. It's a great setup for projects aiming to provide a tailored experience across different regions, utilizing Next.js's built-in support for internationalization.
  - **`components/`**, **`constants/`**, **`context/`**, **`lib/`**: For reusable components, constants, context providers, and library functions respectively.
  - **`middleware.js`**, **`navigation.js`**, **`i18n.js`**: For application middleware, navigation, and internationalization setup.
- **`.env`**: An environment variables file where you can store sensitive or environment-specific settings, such as API URLs.

- **`node_modules/`**: Houses all the npm packages and dependencies your project needs, installed based on the `package.json` file.

- **`package.json`**: Defines the project dependencies, scripts, and general metadata about the project. This includes scripts for starting the application, installing dependencies, and other command-line tasks.

```

```

## Design tokens

[`tokens.json`](../docs/specs/ui-ux/assets/tokens.json) is the source of truth for semantic colours, spacing, radius, breakpoints and the content cap. Regenerate and commit the CSS after changing tokens:

```sh
cd frontend
node scripts/generate-tokens.cjs
node scripts/generate-tokens.cjs --check
pnpm test --maxWorkers=6
```

Builds consume committed `src/assets/styles/tokens.css`; no generator runs during a build. The Vitest drift test checks that the source and generated file agree.

Tailwind 4 and these generated files are the only styling system: there is no Sass, and new code adds no Emotion styling (`sx`, `css`, `styled`, `@emotion/*`). Lint enforces this; see [spec 07](../docs/specs/07-release2-stack-decisions.md).

New code uses role utilities only: `bg-surface-raised`, `text-text-secondary`, `bg-action-primary`, `text-action-on-primary`, `border-border-control`, `ring-focus-ring` and `bg-status-warning-bg`. Do not add hex values or numbered palettes. Alpha roles (`bg-overlay-scrim`, `bg-state-hover`) include their source opacity. Light is the default; `[data-theme="dark"]` overrides the role values. Theme switching is a separate ticket.

Use `p-space-1` through `p-space-9` (4, 8, 12, 16, 24, 32, 48, 64, 96 px), `gap-space-5`, `rounded-small`, `rounded-medium`, `rounded-large`, `rounded-pill` and `max-w-content` (1200 px). Every padding, margin and gap uses one of these nine steps: `p-space-5`, not `p-5` or `p-[24px]`, and `var(--spacing-space-5)` in a CSS file. When a design falls between two steps, take the nearest. `src/tests/lib/tokenUsageGuard.test.ts` fails on anything else, and on palette or hex colours, Tailwind's own radii and `text-sm`-style sizes, a `type-*` name that does not exist, and a pixel copy of a named breakpoint; `0`, `auto` and 1 to 2 px optical nudges are allowed, and so are the `sx` values of the legacy MUI screens until each is redesigned. Breakpoint variants are `mobile:` (375 px reference), `tablet:` (768 px), `shell:` (1024 px), and `desktop:` (1280 px reference); emitted rem values follow Tailwind's breakpoint ordering at the standard 16 px initial font size. Existing `md:` and `lg:` remain unchanged.

Show every amount of money with `<Money>` from `src/components/formatting/Money.tsx`: `variant="figure"` for a headline amount on its own, and the default for tables, lists and sentences, where it keeps the size of the text around it. Inside a translated sentence use `t.rich` with `moneyValues`. Use `useMoneyText` only where markup cannot go, such as an accessible name.

Legacy custom `--color-*` names are retained as aliases in the token file's `legacyColor` map. They pick up the nearest semantic role in both themes; this is a compatibility bridge, not a full dark-mode conversion of old screens (literal colours and MUI are unchanged). Typography is generated separately as described below.

## Typography

The nineteen roles in `tokens.json` generate `src/assets/styles/typography.css`:

```sh
node scripts/generate-typography.cjs
node scripts/generate-typography.cjs --check
pnpm test --maxWorkers=6
```

Commit the generated CSS and its reviewed Vitest snapshot alongside a token change. Builds consume the committed output without running a generator. Sizes are rem values relative to the standard 16 px root, with mobile first and desktop sizes from the 768 px tablet breakpoint.

Apply one `type-*` utility for family, size, line height and weight together: `type-title-2xl`, `type-title-xl`, `type-title-lg`, `type-title-md`, `type-title-sm`, `type-title-xl-mono`, `type-body-large`, `type-body`, `type-body-small`, `type-body-strong`, `type-label`, `type-caption`, `type-caption-strong`, `type-mono`, `type-mono-large`, `type-mono-small`, and `type-prose-h4` through `type-prose-h6`. Responsive/state variants work normally, for example `tablet:type-title-lg`. A title style never sets the semantic heading level. The three prose utilities are for user-written Markdown only; its renderer and the page heading hierarchy are separate tickets.

Source Serif 4, Source Sans 3 and Source Code Pro are self-hosted by `next/font` in normal weights 400 and 600 with `display: swap`. `font-primary` remains an alias of the sans stack; MUI regular is 400 and medium/bold are 600. Sans and mono include self-hosted Noto Sans for the ada sign. Automatic system-font fallbacks are disabled so they cannot intercept that glyph before Noto Sans.

`LocaleFonts` loads the Noto Serif/Sans JP pair only for `ja`, or the SC pair only for `zh`. Each pair has about 125 KiB of compressed font-face CSS, so it stays behind a client `dynamic()` import: a server import, even a conditional one, puts it in the layout stylesheets that block the first render of every language. These faces have preloading disabled; font binaries are requested only when the glyphs are used. If the import fails, the page keeps its fallback fonts.

Japanese/Chinese bodies and `type-body*` running text have 1.7 line height; labels and other roles keep their scale. Table figures and mono roles use tabular numerals. Use `tabular-nums` on amounts rendered in other type roles. `font-size-adjust: from-font` normalizes fallback x-height where supported; older browsers retain the normal family fallback.

For an ada-glyph check, inspect a `type-mono` span containing only ₳ in Chromium’s Rendered Fonts panel: it must name Noto Sans.

## Device theme

`useTheme` from `@/hooks/useTheme` exposes `theme` (`light`, `dark` or
`system`), `resolvedTheme`, `setTheme`, `isSaved` and `retry`. All consumers
share one tab-local store. Anything that shows or changes the theme must use
this store rather than creating its own state or storage. The visible control is
the Theme row in Preferences.

The theme is the optional `theme` field in the version-1 `1694.preferences`
local-storage entry. Each save also copies the whole entry to the browser's
settings database (see [Settings database](#settings-database)). Choosing System
removes that field, preserving sibling preferences, and removes the entry if
only `v` remains. Invalid JSON,
unknown versions and invalid theme values fall back to System. No cookie,
request field or account/session state is used. Storage failures leave the
choice active in memory for this tab; `isSaved` is false and `retry()` attempts
the same choice again. Successful writes synchronize other open tabs.

The locale layout inserts `themeInitScript` into the head through Next's
`useServerInsertedHTML`, before the body is parsed. This keeps the fixed inline
bootstrap outside client reconciliation, including under browser test injection.
It resolves the stored choice before first paint. The client store then follows
OS changes while System is selected. Keep the bootstrap self-contained: it is
serialized as inline JavaScript and must not reference imported helpers. Keep
Emotion's explicit insertion-point meta in this head: otherwise client module
initialization can insert an extra meta before the bootstrap and break hydration.

The same bootstrap applies text size (`data-text-size` on `<html>`) and reduced
motion (`data-motion="reduce"`). CSS animations and transitions follow the
attribute on their own. JavaScript that animates or scrolls smoothly must ask
`prefersReducedMotion()` from `@/lib/motion`, which covers both the device
setting and the preference.

MUI has one CSS-variable palette whose values reference the generated role
variables. It neither owns `data-theme` nor persists a second preference. Keep
`storageManager={null}` and `colorSchemeNode={null}` on `AppThemeProvider`.
MUI's native-color support permits CSS variables in its derived colors. Alert
and other legacy component colors are explicitly mapped to roles so light-mode
color derivations do not darken readable text in dark mode.

Run `pnpm test --maxWorkers=6`, `pnpm typecheck`, `pnpm lint`, `pnpm format`
and `pnpm build`.

### Settings database

`src/lib/settings` is the app's one settings service, over one IndexedDB
database: name `1694`, store `settings`, one plain value per key.
`SettingsProvider` wraps the whole app in the locale layout. At boot it reads
every setting into memory once, then follows changes made in other tabs. Until
that read finishes a setting has its fallback value. When storage is blocked,
choices last for the page.

A new preference, remembered view or cached server setting goes here, never in
its own `localStorage` key. Describe it with a key, a fallback and a zod schema
(shared ones live in `definitions.ts`), then pick the hook from
`@/hooks/useSettings`:

| Hook                                 | Use it for                                                               |
| ------------------------------------ | ------------------------------------------------------------------------ |
| `useSetting(setting)`                | A value that is live in every component and tab                          |
| `useRememberedView(setting)`         | A view choice that opens as it was last left, without moving other views |
| `useRememberedAddressView(param, …)` | The same, when the address holds the view; a view in a link still wins   |
| `useServerSetting(setting, query)`   | Something the server publishes: stored copy first, background refresh    |
| `useSettings()`                      | The service itself. Outside React, import `settings`                     |

What it holds:

| Key                                                | Value                                                                 |
| -------------------------------------------------- | --------------------------------------------------------------------- |
| `1694.preferences`                                 | Copy of Preferences                                                   |
| `recentVisits`                                     | Last eight record pages                                               |
| `notificationRole`                                 | Role that notifications act for                                       |
| `aiModel:<network>:<role>:<credential>`            | AI model picked for a role                                            |
| `preferences.expandAll`                            | Preferences rows open                                                 |
| `view.charts`                                      | Charts or tables                                                      |
| `view.constitutionComparison`                      | Inline or side by side                                                |
| `view.drepPopulation`                              | DRep group on Analytics                                               |
| `view.directoryFiguresOpen`                        | All DRep directory figures on a phone                                 |
| `view.editor`                                      | Formatted or Markdown writing                                         |
| `view.queueOrder`, `view.roleQueueOrder`           | Voting Center list order                                              |
| `view.voterNotesByStake`                           | Voter notes by stake or by date                                       |
| `server.siteDisplay:<locale>`                      | Site notice and footer links                                          |
| `server.protocolParameters`                        | Network parameters for building transactions, read anew after an hour |
| `server.account.notifications:<role>:<credential>` | Notification settings, forgotten when the role session ends           |

Drafts, receipts, uploads, sign-in state and tokens stay out. So do filters,
pages and directory sorting, which belong to the address, and the fee choice on
a vote, which is made each time.

Preferences still read local storage first: the theme script and the language
redirect run before any database can answer. If that entry is missing, the
database copy restores it. `legacy.ts` moves older local storage keys into the
database. Cypress test isolation does not clear IndexedDB, so
`cypress/support/browserDatabases.ts` deletes this database and the saved
drafts before each test.

## Icons

New UI uses `Icon` from `@/components/ui/Icon`, backed by named Lucide imports.
Existing screens keep their icons until their redesign ticket. Pass an explicit
`size` of `16`, `20` or `24`; the info bubble uses `20`, never `18`.

```tsx
import { Icon } from '@/components/ui/Icon';

<Icon name="info" size={20} label="About these amounts" />
<button aria-label="Close"><Icon name="x" size={20} /></button>
```

A nonblank `label` exposes an image with that accessible name. Omit it when the
icon is decorative or its containing control already supplies the name. Labels
come from the caller's translated messages. Icons never receive focus. Colour
inherits from the surrounding text role; stroke width stays at Lucide's default.
There are no colour, stroke, style, class or arbitrary SVG props.

`IconName` is the finite registry in `components/ui/icon.types.ts`. Add a named
import and registry entry in `Icon.tsx` when a redesigned component needs another
symbol; do not use wildcard imports, dynamic loaders or the whole Lucide catalogue.
Update the registry test and production bundle expectation with it.
`pnpm test:icons-bundle` builds the actual component with production tree shaking,
asserts exactly which Lucide icon modules survive, and prints its minified size
(React is external). Run it alongside `pnpm test --maxWorkers=6` and
`pnpm typecheck`, which also verifies the rejected 18 px and styling props.

### Anonymous shell bundle checks

`pnpm test:notification-bundle` verifies that the drawer's Markdown renderer is
reachable only through an async chunk. The guard checks emitted modules, not
source syntax, and runs in `test_frontend`. It isolates the drawer; it does not
assert that routes with their own Markdown UI defer the same dependency.

`pnpm test:agent-tools-bundle` does the same for `BrowserAgentTools`: the agent
tools catalogue, its adapter and Zod are loaded only by a browser with WebMCP.

To measure a shell change, make matching `pnpm build` builds before and after the
change, with identical env, fixture APIs and Chrome settings. Enable
`productionBrowserSourceMaps` locally for attribution, not in the shipped
config. Use three fresh browser contexts per route on `/en`, `/en/analytics`,
`/en/cardano-governance-actions`, `/en/cardano-governance-pulse`, `/en/dreps`,
`/en/dreps/list`, `/en/learn/cip-1694` and `/en/voting-center`; do not interact.
Sample Resource Timing after load and hydration. Repeat with Next.js Flight
requests (`_rsc`) blocked to isolate document startup from link prefetch. Within
each build, intersect
same-origin `/_next/static/` JavaScript URLs across the 24 samples, then sum
`encodedBodySize` and `decodedBodySize` once per shared URL. Use that build's
source maps to attribute modules; don't treat the whole size of a mixed chunk
as the size of one dependency.

## Opt-in Turbopack audit (#706)

`pnpm dev`, `pnpm build`, the default image target, and GitLab CI still use
Webpack. These commands exercise the pinned Next.js version without changing
release behavior or Cache Components settings. Use a disposable checkout, the
Node/pnpm versions in `package.json`, and `pnpm install --frozen-lockfile`.

From `frontend/`:

```sh
pnpm dev:turbopack --hostname 127.0.0.1 --port 3106
# Use the Next.js MCP client on http://127.0.0.1:3106/_next/mcp:
# tools/list must expose get_compilation_issues; call it and inspect issues.
# Stop the dev server before running the production checks.

pnpm analyze:turbopack --output --snapshot audit-706
pnpm exec next analyze export --snapshot audit-706 --route '/[locale]' > /tmp/1694-audit-706.jsonl
```

The export reads the capture without rebuilding. Alternatively, run
`pnpm analyze:turbopack --port 4106` for the interactive UI, select a route and
client module (for example `next-intl`), and inspect its import chain. Analyzer
artifacts can reveal source and paths; keep them local and use fixture values,
not deployment secrets. Analysis is bundle evidence, not browser timing.

### Production parity

1. Run `node ci/run-browser-tests.mjs` then
   `FRONTEND_SMOKE_BUNDLER=turbopack node ci/run-browser-tests.mjs` from the repo
   root, sequentially (both write to `frontend/.next`). Use the same browser and
   fixture on each pass. The isolated Webpack-only note-response fixture is a
   control, not a Turbopack route in the shipping app. To iterate on HTTP behavior,
   run each pass with `CYPRESS_SPEC=SEO/publicResponses.cy.ts` first.
2. Use a separate clean checkout without `frontend/node_modules`, `.next` or
   local env files: the Docker build copies the entire frontend directory.
   Create `frontend/.env.production` with the following
   **test-only** release placeholders (never copy a deployment environment):

   ```dotenv
   NEXT_PUBLIC_BASE_URL_API=__NEXT_PUBLIC_BASE_URL_API__
   NEXT_PUBLIC_NETWORK_ID=__NEXT_PUBLIC_NETWORK_ID__
   ```

   Build both from the same commit with Docker BuildKit:

   ```sh
   docker build -f frontend/Dockerfile -t 1694-audit:webpack-16.5.3 .
   docker build -f frontend/Dockerfile --target runner-turbopack -t 1694-audit:turbopack-16.5.3 .
   ```

   Run them locally on separate loopback ports (e.g. `-p 127.0.0.1:3107:3000`
   and `-p 127.0.0.1:3108:3000`) with the same `NEXT_PUBLIC_BASE_URL_API` and
   `NEXT_PUBLIC_NETWORK_ID` values. Point both at the same disposable fixture
   API reachable from the containers; use `--rm` and stop both after testing.
   Compare image size/build time, startup and first-paint network labels for ID
   `0` and `1` using `SEO/footerNetwork.cy.ts`. From the installed frontend
   checkout, match the Cypress process environment to each running container
   (change the port and network ID for each pass):

   ```sh
   CYPRESS_BASE_URL=http://127.0.0.1:3107 CYPRESS_BACKEND_URL="$NEXT_PUBLIC_BASE_URL_API" \
     NEXT_PUBLIC_NETWORK_ID=1 pnpm exec cypress run --browser chrome --spec cypress/e2e/SEO/footerNetwork.cy.ts
   ```

   Check that server requests reach
   the injected URL, not a build-time token. Compare raw document responses
   (redirects, 404s and fixture outages) and actual RSC navigation status,
   redirect chain, content type and freshness. A bare `RSC: 1` probe may first
   redirect to a hashed `_rsc` URL; record the hop and compare the final response.

3. Record the SHA, cold/warm build conditions, image and smoke results before
   drawing a conclusion. The original image job took 403.6s, with about 2.8
   minutes in Webpack compilation; local compile time alone is not comparable.
   Keep Webpack as the default until #695 is verified and the parity matrix is
   green. Remove `frontend/.env.production` from the disposable checkout after
   the check.

## Production browser tests (CI job `ui-chrome-tests`)

Use Node 26.13.1, pnpm 12.21.0 and an installed Chrome. From this directory:

```sh
pnpm install --frozen-lockfile
pnpm exec cypress install
node ../ci/run-browser-tests.mjs
```

The runner builds production assets, starts Next on `127.0.0.1:3000`, waits up to
60 seconds for an HTTP success on `/en`, runs `cypress run --browser chrome`, and
stops its process group on success, failure or interruption. It refuses an occupied
port. No database, backend, seed data, chain access or wallet is required. Public
build values default to the examples in the runner; no production secrets are used.
Browser API calls use fixtures registered before spec-specific intercepts. An
unstubbed API request fails the test, rather than reaching a real service.

To use another local port or public API origin, pass matching build/test URLs:

```sh
CYPRESS_BASE_URL=http://127.0.0.1:3100 \
CYPRESS_BACKEND_URL=http://127.0.0.1:8100 \
NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:8100 \
node ../ci/run-browser-tests.mjs
```

The runner rejects mismatched API URLs. For an already-built Compose application,
`pnpm exec cypress run --browser chrome` keeps the original defaults
`http://frontend:3000` and `http://backend:8000`. Set `CYPRESS_BASE_URL` and
`CYPRESS_BACKEND_URL` to override those defaults; the latter must match the API URL
baked into that build. These values are public URLs, never credentials.

The suite was trimmed to critical paths: wallet sign-in and session, governance
actions list/detail/votes, voting ballots and queue, DRep directory and
delegation, profiles, notes, proposals and polls, surveys, entities and groups
directories, home/header/locale routing/system pages, the accessibility smoke,
dev pages not in production, and the SEO gate. CI runs it in 4 shards. Retired
specs can be restored from git history if a regression shows they are needed.

### Selection and evidence

The job uses the same CI rules as the static and unit checks: merge request
pipelines and non-`main` push pipelines, subject to the workflow rules. It has a
30-minute timeout, no Docker-in-Docker or deployment dependencies, a frozen pnpm
install, a lockfile-keyed pnpm store cache and a fully versioned Cypress/Node/Chrome
image. The tags select the Linux Kubernetes runner, not an ARM Mac runner. Failed
runs retain videos and screenshots for one week.

All four browser shards must pass alongside the static checks and three Vitest
shards. See [Clean dependency preflight](#clean-dependency-preflight) for the
merge review and project gate rollout.

### Quarantine

[`cypress/quarantine.json`](cypress/quarantine.json) is the only exclusion list.
Use exact spec paths, a concrete reason and the restoring work-item URL. Do not
add scattered `it.skip` or suppress uncaught exceptions. Removing a quarantine
requires running that whole spec successfully and completing its restoring ticket.
The config prints every discovered file as `ACTIVE` or `QUARANTINED` with reason
and ticket. Missing/duplicate entries, missing reasons/tickets and an entirely
quarantined suite are errors. New spec files are active by default.

The quarantine list is currently empty, so every spec, including the locale checks, runs in the job.
At the #271 baseline, the inventory is 27 spec files: 24 active specs with
330 tests, and those same three quarantined specs. New specs remain active by
default.

### Verification and runtime

Baseline at `5e62e40c` on 24 November 2026: 10 specs, 24 tests, 20 passed, four
failed in 41 seconds. The two NewNote tests require a backend/wallet and both
wallet connection specs fail at the old modal selector. After fixtures and
quarantine: seven specs, 20 tests passing. Production build plus suite measured
203.9 seconds locally (Node 26.13.1, Cypress 16.3.0, Chrome 158.0.8127.88). The
suite itself took 23 seconds. This excludes dependency installation/image pull;
the CI image pins Chrome 157.0.8103.50. CI-runner runtime and image startup are
not claimed as verified. The target is under ten minutes end to end.

Start splitting into balanced independent jobs when the active suite reaches
50 specs or warm-cache total runtime exceeds eight minutes on three consecutive
merge requests, whichever occurs first. Keep the ten-minute target, one shared
quarantine list and complete inventory logging in every split job.

Offline checks from the repository root:

```sh
python3 ci/tests/browser-ci.test.py
node --test ci/tests/browser-runner.test.mjs
```

They are wired into existing CI test jobs. A temporary broken assertion in an
active spec failed locally and generated two screenshots and a video;
the assertion was restored. The operator still needs to verify the pinned image
starts on the runner, measure full CI duration, check target/event selection and
confirm a red remote run exposes its artifacts. Do not deploy to verify this job.

## About DReps reading page

`/dreps` uses the shared shell and UI primitives. Page-specific strings live in
`learn.aboutDreps` in all six locale catalogs. Visitor copy was transcribed from
Penpot file `567e025f-9099-812e-8008-f346ae1e37b3`, page `09 Learn`, revision 2192
([About DReps board](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=ca3cd1cc-cca9-5ba7-8c55-c8c508615f69&board-id=af8d0047-9bcc-5927-9580-6d2547b02eeb)).
The five non-English catalogs remain drafts pending community review in #270.
The connected/owner boards exist in English; their localized state and fallback
strings are also drafts. Keep the ICU `{name}` placeholder in delegation copy.

The fourth section reuses the wallet, ownership and delegation hooks used by
existing account UI; the Home DRep band does not exist yet. Ownership must be
confirmed before showing profile actions. Loading, errors and an absent delegation
never produce a fabricated timeline link; special always-abstain/no-confidence
choices do not have a profile timeline. Owner status comes from the profile record,
not from the fact of ownership. Delegation cache keys include the stake credential.

Reference widths and the 720 px reading measure follow spec 03 sections 6.1/6.4.
Use `min-[96rem]` for the wide override, not mixed px/rem breakpoint units: Tailwind
sorts the latter ahead of `lg`, letting the narrower grid win at 1536 px. Space
utilities use the generated `space-1` through `space-9` token names. Stable section
fragments are `what-is-a-drep`, `what-dreps-vote-on`, `how-delegation-works`,
`choose-a-drep`, and (except for owners) `become-a-drep`.

In the browser suite, `/dreps` is covered only by the accessibility smoke below.

## Accessibility and reflow verification (#271)

`cypress/e2e/Accessibility/site.cy.ts` checks the full production shell, Home,
About DReps, CIP-1694 and the four system states, in both themes. It runs
`cypress-axe` with no serious/critical exclusions, a nine-width overflow/grid
loop from 320 through 1920 px, and WCAG text-spacing checks at 320 and 640 px.
The full-document scan gets a 10-second command budget. A 640 px viewport is a
reflow regression test, **not** a claim that browser zoom was exercised.

Use the production runner above. It now serves the checked-in conversation
archive on the configured **HTTP loopback** API origin and seeds its own fresh
CIP source cache from `src/tests/fixtures/cip1694.md`, with a synthetic long-code
block for the scrolling regression. It refuses occupied ports, cleans up both
servers and its temporary cache, and never seeds a shared/application cache.
For a locally installed Chrome for Testing outside the usual search paths:

```sh
CYPRESS_BASE_URL=http://127.0.0.1:3100 \
CYPRESS_BACKEND_URL=http://127.0.0.1:8100 \
NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:8100 \
CYPRESS_BROWSER=/absolute/path/to/chrome \
CYPRESS_RETRIES=0 node ../ci/run-browser-tests.mjs
```

The CI default remains `--browser chrome`. `cypress-axe` 1.7.0 advertises peers
through Cypress 15; its inject/check commands were exercised against the repo's
pinned Cypress 16.3.0 rather than downgrading Cypress or hiding the peer warning.
The development reader fixture is not shipped. Its loading/error/stale renderer
contracts remain covered by `src/tests/components/CipReader.test.tsx`. The main
CIP reading column and appended sections precede source metadata in DOM order;
existing CSS grid placement preserves the drawn layout. `CipReadingOrder.test.tsx`
protects that order.

[Spec 03 section 11.3](../docs/specs/ui-ux/03-design-system-and-shell.md#113-built-browser-verification-27-november-2026-271)
records the real 200% Chrome zoom method, keyboard walk-through and measured
browser versions. VoiceOver/Safari and NVDA/Firefox acceptance is still open;
automated semantics and contrast checks cannot replace those passes.

The final #271 production build plus all 330 active browser tests passed with
retries disabled in 662.3 seconds locally (the Cypress suite itself took 6m47s).
This is above the original ten-minute target and below the twenty-minute job
timeout; it is not a measurement of the CI runner. Record a normal automatic CI
run and apply the split policy above rather than increasing retries, dropping
coverage or adding quarantine entries to meet the budget.

For verification in separate Git worktrees, run a frozen-lockfile install in
each checkout. Do not share a `node_modules` symlink between worktrees: pnpm
can rewrite hoisted dependency links relative to the other checkout, breaking
resolution when that checkout is removed.

## Unsaved work (#285)

`UnsavedChangesProvider` wraps the shell and route content inside the existing
locale/wallet providers. Forms call `useUnsavedChanges({ dirty, work,
allowNavigation })`. `markSaved()` suppresses the current guard synchronously;
call it only after a successful request, then reset the form's saved baseline.
Failed requests keep both the guard and the account-scoped device draft. Both
note editors restore device text with `keepDefaultValues`, so a restored draft
still differs from the empty or server-saved baseline. Saving disables their
native form controls until the request finishes. The edit form also stays
disabled until its initial saved note arrives.

The provider owns the UI SDK confirmation dialog and the native `beforeunload`
handler only while an editor is registered. On other pages it preserves the
native router context and mounts no leave dialog or unload listener. History
indexing remains document-wide, so Back from the first editor is still known.
Capture-phase link handling covers the shared shell as well as plain
links. The pinned Next 16 App Router context adapter covers programmatic push,
replace and refresh. Back, Forward and the editors' Cancel buttons use the
history adapter; tracked Next route entries restore and replay once. It preserves Next's history
state, adds a session/index marker and returns to the current entry before
asking; acceptance replays the original traversal. Install it once, before
Next's passive history effect. Cross-document departures use the browser's
own prompt. No route, key, token or form value is sent anywhere by the guard.

Profile edit entry points use `useStartProfileEdit` with `data-profile-edit` on
its link. The link prevents default navigation and calls the shared registry's
`requestHandoff(initialize, href)`: confirmation occurs before any profile state
or storage mutation, including A → B edits at an identical URL. Keep editing
runs neither callback nor navigation. Leave runs initialization exactly once and
then uses the provider's underlying router, avoiding a second confirmation.
Do not call the initializer from a separate menu selection event or navigate
outside that handoff. Modified clicks retain ordinary link behavior without
mutating the current tab's profile. The attribute only delegates capture to this
handler; it is not permission to bypass the guard.

The profile layout uses the same guard. Its compatibility adapter observes
named and unnamed native fields, uploads, and add/remove controls without
redesigning the legacy editors. In-wizard navigation stays available. Final
submission clears the guard; the success page is not guarded. The profile
redesign can call the shared hook directly instead of the compatibility adapter.

The note warning copy matches the #285 board. The profile warning makes no
promise that every legacy wizard control has been persisted. The other catalogs carry the same English
fallback values to retain the project's required identical key set; translation
and community review remain #286. #350 owns the later, storage-aware note-leaving
copy and discard experience; this change does not delete the existing device
draft when leaving.

## Delegation result verification

The dev-only `/en/dev/delegation` gallery renders confirmation/signing and the delegation result states without a wallet or a real transaction. It is excluded from production builds. The focused tests use mocked transaction submission and polling:

```sh
pnpm test src/tests/delegation --maxWorkers=6
# With pnpm dev running on localhost:3000:
pnpm exec cypress run --config-file cypress.dev.config.ts --spec cypress/dev/delegation.cy.ts
```

The browser spec covers 375, 768 and 1280px result dialogs in both themes, focus entry/return, Escape, external links and Check again. Screenshots disable Cypress's timer pause because pausing Next's development overlay can throw inside the overlay's React root. All application exceptions still fail the tests. Real Preview wallet, underfunded-wallet and screen-reader acceptance remain in #287.

A submitted delegation is tracked in the current browser app session, including after dialog dismissal and route navigation. Timeout does not establish rejection: Check again polls the original body hash. Another delegation entry for that stake address reopens the unresolved result instead of resending. A full page reload ends in-memory tracking; use the transaction hash to check the explorer before starting again. Confirmation alone invalidates the originating stake key's current-delegation query. Explicit wallet send errors and network refusal show their reason, and CIP-30 API errors that stop before sending (invalid request, refused, account change) report that nothing was sent; an uncertain/lost submission response tracks the signed body's hash rather than offering a retry.

Cardanoscan transaction bases are independent of the existing Cexplorer configuration in `src/constants/urls.ts`. Mainnet uses `https://cardanoscan.io/transaction/`; Preview uses `https://preview.cardanoscan.io/transaction/`. The Preview host resolves and serves a valid HTTPS endpoint, but automated access is challenged by Cloudflare; live transaction-page acceptance remains part of #287. New message keys have English fallbacks in every catalog to preserve the catalog contract. Translation and community review remain in #286.

## Directory acceptance (#300)

Run `pnpm test:directory-browser` for the production-build fixed-fixture directory
suite (the toolbar, list, Get DReps and delegation specs in
`cypress.directory.config.ts`). For a focused diagnostic, set `DIRECTORY_SPEC`
to one of those spec paths. Do not infer native screen-reader or zoom acceptance
from these runs. See the [acceptance contract and limitations](../docs/implementation/300-directory-acceptance.md).

### Votes tab acceptance

`pnpm test:votes-browser` builds the production app against a disposable HTTP
fixture, verifies anonymous script-stripped summaries and verified vote-rationale
excerpts, then runs `cypress/dev/votes.cy.ts` in Electron. It stops its own app
and API afterward. `VOTES_BROWSER_API_PORT` can pin the fixture port; reuse a
build only with that same port and `VOTES_BROWSER_REUSE_BUILD=1`. No deployed
API or chain service is contacted. Cypress must be installed (`pnpm exec cypress
install`). This covers the Votes tab and shared Select in directory/delegators;
it is not live-chain, native-speaker or native screen-reader acceptance.

### Offline page and updates (#895)

Run `pnpm test:offline-browser` after `pnpm build`. It starts the production
server twice, as two releases, and checks the service worker in headless Chrome:
registration, the kept files, the offline banner, the offline page in every
language, and the update prompt. Set `CHROME_BIN` when Chrome is not in
`/usr/bin`, and `OFFLINE_SHOTS=<folder>` to save screenshots. It is not a CI job.
See the [spec](../docs/specs/895-offline-page-and-updates.md).

## Public metadata and canonical policy

`src/lib/publicMetadata.ts` is the canonical/alternate authority. `SITE_ORIGIN`
may override the production default `https://www.1694.io`, but must be an HTTPS
origin without credentials, path, query or fragment. Set the **same value at
build and runtime**: static pages have pre-rendered metadata. Do not set only a
runtime override on an image built for another origin. Request Host and forwarded
headers are not configuration. Invalid configured values fail instead of emitting
untrusted canonicals. No new variable is needed for the default production host.

See [the route/locale/query contract](../docs/specs/430-public-metadata.md) before
adding a public metadata consumer or sitemap entry. A locale-shaped URL is not
proof of translated/indexable content. The explicit `publicRouteLanguages`
inventory also governs the proxy's HTTP language links.

After `pnpm build`, run the production raw-HTML/hydrated-document check with an
installed local Chromium (no backend or remote infrastructure is required):

```sh
CHROME_BIN=/path/to/chromium pnpm test:metadata-browser
```

It owns local ports 19450–19452, seeds a temporary CIP source cache, serves a
fixture public API, compares eight en/de page responses with the browser DOM,
checks reciprocal HTTP/HTML alternatives and four exclusions, and tears down its
own processes/cache. Keep those ports free. The local test API deliberately lacks
the conversation archive; its warnings demonstrate that metadata remains stable
when that independent source is unavailable. This is not deployed-host validation.

### Public home snapshot (#435)

Home loads the existing public metrics and seven-item activity page concurrently
at request time. It skips build-time prerendering because the release image
receives the API URL at container startup. Both requests use `no-store`, a
five-second timeout, an allowlisted response and no forwarded visitor
credentials. The heading, search and editorial content stream without waiting
for either read. Each panel hydrates its existing query key in a separate
Suspense boundary whose fallback is the panel itself with `pending` set: the
same loading shape, its query disabled, so nothing shifts or fetches while the
server seed streams. Activity observes metrics freshness without starting a
competing request; it omits the current-epoch marker until fresh metrics are
available. Metrics stay query-fresh for the backend's 60-second cache window;
Check again/Try again still refresh explicitly. A failed refresh retains
the last successful figures with error/stale treatment, not invented zeroes.
Server failures render existing unavailable panels while client recovery runs.

Production fixture verification using the container entrypoint (on macOS,
put GNU `sed` on `PATH` so it accepts the same `-i` syntax as the image):

```sh
NEXT_PUBLIC_BASE_URL_API=__NEXT_PUBLIC_BASE_URL_API__ NEXT_PUBLIC_NETWORK_ID=0 pnpm build
HOME_SNAPSHOT_RUNTIME_ENV=1 CHROME_BIN=/path/to/chrome pnpm test:home-snapshot-browser
```

The harness refuses a build without the placeholder, runs the entrypoint under
`sh` on a temporary copy of the standalone build and injects the fixture URL at
startup. For a build-time API URL instead, build with
`NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19460/api` and omit
`HOME_SNAPSHOT_RUNTIME_ENV`.

The fixture checks anonymous script-stripped HTML, fresh/partial/stale/down
states, public-only hydration data, credential isolation and real-browser refresh.
It also holds each server request independently until Chromium sees the heading,
search trigger, editorial content and other panel, then releases or rejects it
and checks recovery via the existing retry control.
Set `HOME_SNAPSHOT_BASELINE` to another equivalently built frontend directory to
compare three alternating cold-browser navigations with warm server processes.
`HOME_SNAPSHOT_EVIDENCE` optionally saves the result JSON. Ports 19460–19463 must
be free. It starts and stops only its own Next/Chrome/API processes. This is a
local lab comparison, not a Core Web Vitals result. No new environment variable,
migration or persistent frontend cache is required in deployment.

### Shared-image footer network check (#697)

The footer on static pages must show the deployment network before React loads.
The shared image's startup script substitutes the raw `NEXT_PUBLIC_NETWORK_ID`
in prerendered HTML and browser bundles. Use literal IDs `0` (Preview) and `1`
(Mainnet), as in deployment.

To verify the shared image locally, build from `frontend/` with
`NEXT_PUBLIC_NETWORK_ID=__NEXT_PUBLIC_NETWORK_ID__` and
`NEXT_PUBLIC_BASE_URL_API=__NEXT_PUBLIC_BASE_URL_API__`. For each network, copy
`.next/standalone`, `.next/static`, and `public` into a fresh temporary standalone
app (the static files go in `.next/static`). Start it with `sh scripts/entrypoint.sh
node /path/to/copy/server.js`, using the copy's `.next` as `APP_ROOT`, loopback
`HOSTNAME`, and the selected network ID. Set `NEXT_PUBLIC_BASE_URL_API` and
`CYPRESS_BACKEND_URL` to the same unused loopback API origin (browser reads are
stubbed). Set `CYPRESS_BASE_URL` to the running app and pass the same network ID
to the Cypress process:

```sh
pnpm exec cypress run --browser chrome --spec cypress/e2e/SEO/footerNetwork.cy.ts
```

The spec also runs in ordinary browser CI on Preview. It checks the first label
with application scripts blocked, then checks hydration and client navigation
with anonymous and restored wallet sessions.

### Public SEO response gate (#436)

```sh
CYPRESS_BROWSER=/usr/bin/chromium pnpm --dir frontend test:seo
```

This focused command runs the existing Preview/production indexing fixture and
rendered-chart contracts, the response-validator Vitest failure injections, and
one active Cypress SEO spec through `ci/run-browser-tests.mjs`. Requirements:
the pinned Node/pnpm versions above, installed Cypress/Chrome, Python 3 with
PyYAML/jsonschema, and Helm 3. No database or live API is needed. The ordinary
`ui-chrome-tests` inventory automatically includes `SEO/publicResponses.cy.ts`;
policy tests also remain in `test_shared_gateway` and validator tests in
`test_frontend_unit`. CI rules, quarantine and retry policy are unchanged; the
SEO spec itself uses zero retries.

For other focused local browser debugging, `CYPRESS_SPEC` accepts exactly one
active path relative to `cypress/e2e`, never a glob or quarantined spec. It cannot
be combined with CI sharding. Without it the full inventory still runs.

Raw HTTP checks use no redirect following and remove scripts/styles/templates
before looking for public record text. Next's streamed server segments can sit
outside `main` before hydration; their server HTML is valid source evidence,
while separate browser assertions require the record in visible page content.
Raw HTTP Link headers and DOM alternates are checked independently against an
explicit locale inventory, as are canonical pagination/filter/tracking rules.
Client request stubs do not stand in for initial HTTP source tests.

The local runner prints `buildSha`, `sourceDirty`, `deploymentSha: null` and
`deploymentJob: null`. A dirty tree is not pinned-source evidence. This output
is not a deployment claim. After an approved deployment, use the existing
`ci/check-search-indexing.py` with the full SHA, job URL and image tag from the
successful deployment job (see `docs/specs/preview-indexing.md`); retain that
separate evidence. Never reuse an earlier Preview deployment as proof for a
newer source build. No deployment, external link crawl or index submission is
performed by this gate.

The first production fixture run detects four currently absent advertised
route families: `/cardano-funded-entities`, `/cardano-mbos-groups`,
`/cardano-governance-actions` and `/cardano-governance-proposals`. The strict
English/German global-link tests intentionally remain red until those route
implementations land. There is no exclusion list for broken advertised links.
Proposal source/status migration and intentionally noindex voter routes retain
their own implementation acceptance; this gate does not certify release-wide
SEO readiness. See [the gate contract](../docs/specs/436-public-seo-gate.md).

## Note device drafts (#350)

`useNoteDraft` uses the existing profile draft persistence helper, appending a
note namespace and note ID (`new` for creation) to its schema/account/network/
DRep key. Profile keys are unchanged. Only the six note form fields and a
saved timestamp are restored; unfinished files and auth material are not stored.
Writes are serialized and superseded writes are skipped. A completed publish or
save drains outstanding writes before retiring the exact draft; failures retain it.
Discard restores the last published form baseline (empty for a new note).
Edit drafts keep the published version they started from and save against it,
so the server's version check rejects a stale draft rather than overwriting a
newer edit.

The shared `useUnsavedChanges` registry accepts optional `noteDraft` details.
Without them, profile and other legacy guard behavior is unchanged. Note dialogs
promise recovery only after a successful storage write, otherwise offering a
clipboard action and selectable fallback. Native tab-close wording remains
browser-controlled. Notes messages live in the six canonical catalogs under `noteDraft`,
`noteComposer`, `noteDetail`, `noteDelete`, `noteResponses` and `profileNotes`.
Drafts are not human approval; community review for #354 happens in Weblate.

### Governance action detail (#419)

The public action detail uses `(public-actions)/[locale]`, reusing the normal
locale shell but not its streaming loading boundary. Keep the main content out
of the decorative `Background` Suspense boundary: without JavaScript, a streamed
hidden subtree is not readable. The votes route keeps its existing frame.
`getGovernanceActionDetail` validates the record separately from the minimal
frame contract used by votes and route preflight. Detail strings live in the
`governanceActionDetail` namespace of every `messages/<locale>.json` (#425). Identity and source
card slots belong to #420; their DOM order follows the main cards at all widths.

Run `pnpm test:governance-action-routes` against a production build to cover
initial HTML, whole-ID/canonical-link copying, preferences, responsive columns,
contrast/axe and breadcrumb return. For an explicit no-script smoke check, load
the action in a browser context with JavaScript disabled and confirm its heading,
status, votes and GovTool link are visible, with no wallet needed.

### Off-chain proposal detail (#383)

The server-loaded `/cardano-governance-proposals/:id` frame and its public-data,
status, source-content and named widget-slot contracts are documented in
[the implementation notes](../docs/implementation/383-offchain-proposal-page.md).

### On chain list states

The API's `stale` flag is authoritative; the list computes no staleness age.
A failed refresh retains the last stale list. Only a successful `stale: false`
read clears an existing warning; unknown freshness cannot establish currency.

Invalid or repeated URL values are omitted from the API query, named in a
server-rendered warning, and assigned the normalized canonical URL. The raw
invalid variant is `noindex, follow`. After hydration, `history.replaceState`
normalizes the address without a refetch or a second history entry; the warning
remains until the next server navigation. Valid filters and pagination survive.
State content and metadata are server rendered, including in the resolved HTML
stream before React hydrates. Do not treat an indexer's read time as a source's
publication date. Copy lives in all six locale catalogs (#425).

### Who voted card (#422)

The action page server-renders the card from `GET /proposals/:id/votes`: the
five largest DReps and pools by voting power and every committee member (one
read per voting body that votes on the type; no DReps in the bootstrap phase).
The chosen body is the card's own state, not part of the address; "View all"
opens the votes page with `?body=`, left out for the action's default body as
in the votes page's canonical address. The card streams in under a Suspense
boundary, so a slow votes read never holds back the rest of the page. The vote badge, voter table and body switch
(`VoteBadge`, `ActionVoterTable`, `VotingBodySwitch`) are shared with the votes
page. Copy lives in all six locale catalogs (#425).

### DReps analytics verification

The production route is `/en/analytics/dreps`. Directory parity, historical gaps, fixed percentage scales, rolling averages and response
validation also have focused tests in `DRepAnalytics.test.tsx`,
`DRepChartExtensions.test.tsx` and `getDRepAnalytics.test.ts`.

The tab consumes `GET analytics/dreps`, including per-series coverage and
freshness; it does not reconstruct turnout or concentration in the browser.
Non-English copy uses the chart catalog's English fallback pattern until
[language review](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/483).
[Live-chain and native screen-reader acceptance](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/484)
is separate from these unit checks.

### Governance action record cards (#420)

The detail page validates treasury, origin, anchor verification and identity from
one record response. It reuses `FigureBySource`, `FigureStub`, the cycle summary
bar and the configured anchor/explorer link builders. Unknown figures never become
zero. A poll snapshot timestamp is labelled as the recorded final result, not a
closing date. Deposit state is a lifecycle expectation, not proof of a credit.

Unit acceptance lives in `GovernanceActionCards.test.tsx` and
`GovernanceActionIdentity.test.tsx`.

The record API does not expose a lump-sum mandate's planned-use amounts. The
unpublished-awards case explicitly says those amounts are unavailable; it does
not copy numbers from unverified anchor text. Group links use the existing
`cardano-mbos-groups` route, which is currently a coming-later page. No group
profile or entity claiming feature is introduced here.

### Governance action votes page (#423)

`/cardano-governance-actions/<id>/votes` lives in the public-actions route
shell so the initial HTML contains the heading, public rows and pager without
requiring the streaming fallback to be replaced by JavaScript. It uses #415's
votes endpoint and #416's validated address contract (`body`, `q`, `vote`,
`sort`, `page`); changes other than paging reset the page. Ten rows are requested.
Out-of-range pages redirect to the last available page. Ineligible bodies use
the action's eligible-body default (including the bootstrap rule).

`ActionVotesTable` decorates the shared voter columns from #422 with script
labels, vote replacement, date and rationale. DRep rationale links use the
profile Votes tab's `action` query; pool/committee anchors allow only absolute
HTTP(S) or IPFS addresses without user credentials, open in a new tab and use
`noopener noreferrer`. The committee has no voting-power column.

The default body's power-sorted public pages are indexable with record-specific
titles and self canonicals. Search, vote, other-body and alternate-sort pages
remain `noindex,follow`; no translated body alternatives are advertised. New
Messages for the list, action, cards, states and votes live in all six
`messages/<locale>.json` catalogs (#425), including shared financial source
labels. They are drafts for native-speaker review in Weblate, not approved
translations. The components use namespaced next-intl translations so screenshot
capture associates real rendered keys.

Run `pnpm test:action-votes-browser` after a production build configured with
`NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19460`. The local fixture and app use
ports 19460 and 19561 and refuse occupied listeners. The command covers this
page; the fixture applies votes search,
filtering, sorting and pagination to stable public data. No remote service or
wallet is needed. Penpot visual parity and live source review are separate
acceptance checks, not implied by passing these fixtures.

### Client translation namespaces

The locale root sends `shellNamespaces` for persistent chrome, wallet and
system states. Add route-only messages to the nearest segment's
`routeMessagesLayout([...])`, including client components rendered by loading
and not-found states. For an index page that shares a segment with other
pages, scope the page with `getRouteMessages` and `ScopedMessagesProvider`.
Nested providers inherit the locale, shared messages and formatting; only
list additional namespaces. Lists used by several segments live beside
`shellNamespaces` in `src/i18n/clientMessages.ts`. A missing namespace renders
"Message unavailable" rather than failing, so
`src/tests/i18n/routeMessageCoverage.test.ts` checks that every client
component's namespace is sent for each route that renders it. Server
translations and Weblate still use the full locale catalog.

### Governance action localization and Weblate review (#425)

All three governance-action routes use draft catalogs in en/de/ja/sw/zh/vi.
The shared financial widgets use `budgetFigures` and `cycleSummary` from those
same catalogs. The canonical bare vote choices remain `votesTab.*`; the missing
vote badge uses `governanceReference.vote.notVoted`, never the abstention word.
Original action titles/abstracts and group/cycle/proposal names are not translated.
Do not add alternate-language claims for an intentionally original-language body.

- `scripts/test-action-locales-browser.mjs` is a Weblate capture driver only,
  run by `pnpm capture:weblate` after the profile/directory/timeline/votes/notes
  suites; it has no pnpm script of its own. It builds against composed,
  loopback-only list and detail fixture APIs (ports 19460/19462, 19470/19471 and
  19480/19481) and captures 19 English screen/states at both widths into
  `weblate-captures/manifest.json`, recording only rendered catalog keys.
- `ACTION_LOCALES_REUSE_BUILD=1` is for a repeated local run against the same
  loopback API configuration. It rejects a production/capture-mode mismatch.
- After capture, rebuild normally and run `pnpm test:capture-production`.
  The existing protected **manual** `weblate_screenshots` CI job does the capture,
  clean production rebuild/isolation check and idempotent upload. No Weblate
  token is passed to the build, browser or dependency install subprocesses.

Native review remains human work in Weblate. Darlington supplies reviewers via
#462. Review every source/freshness label, H1, metadata/error heading, status date,
counted tab and mobile Voting body control in place on Preview, at both widths.
Check the financial provenance words too. Record each reviewer's real name and
actual review date on #425; all five language sign-offs are still pending.
Passing tests and draft translations are not approval or a deployment.

### Entity route infrastructure (#501)

The canonical family is `/cardano-treasury-funded-entities`: directory, `[slug]`,
`[slug]/body-of-work`, `[slug]/record`, `[slug]/edit`, `[slug]/wallets`,
`[slug]/claim` and `[slug]/dispute`. The old `/cardano-funded-entities` family redirects with 308
before locale or static-file handling, preserving the path and query for GET
and HEAD. The label remains Cardano Entities, in the footer and mobile menu
only.

The profile (`[slug]`) is built (#504, below). The other pages currently call
the site's `notFound()` rather than rendering an empty frame or a ComingLater
screen. The directory/profile/record/owner/claim
and dispute tickets replace those handlers with their real pages. The
`entityRouteResponse` proxy guard must be narrowed or removed as each page
ships: it preserves a real 404 despite the parent streaming/loading boundary,
using the existing fixed-loopback status renderer and shared site not-found
component. HEAD skips rendering; client navigation uses the page notFound().
A failed loopback render retains a minimal localized noindex 404. They consume
`entityPageFrame` for the English browser title and breadcrumb contract and
`entityPath` for stable slug links. Private pages retain explicit noindex
metadata. `ComingLaterPage` keeps `entities` until the real directory ships;
there is no entity placeholder route.

`entityDirectory.ts` owns `q`, `kind`, `profile` and `page`. Search is trimmed,
limited to the backend's 512 characters, and keeps case for display; backend
matching is case-insensitive. Parsing returns every dropped key (including
unknown keys and repeated values); the first repeated value wins.
`entityDirectoryLocation` returns a replace-only correction. Apply that
correction and show its dropped-key notice when the directory UI ships.
`entityDirectoryNavigation` replaces search edits and pushes filter/pagination
changes; discovery changes reset to page one. The writer omits page one and
empty defaults. No storage is read or written.

The queue lists the directory and every published profile in the sitemap; see
[Production sitemap](../docs/implementation/431-production-sitemap.md). Owner,
claim, dispute and record-tab paths are never listed.

### Entity profile (#504)

`[slug]/page.tsx` reads `GET /entities/:slug` through `getEntityProfile`
(`lib/entityProfile.ts` parses the contract strictly: found, moved alias, not
found, failed) and renders `EntityProfileClient`, whose Try again reads it once
more. For a localized document request `entityRouteResponse` looks the profile
up first: found renders, a retired alias is a 308 to the canonical slug, unknown
is a noindex 404 and a failed read a 503 (`Retry-After: 30`), both rendered
through `/entity-route-status` with the profile's own state. HEAD skips the
render; client navigation is not looked up. The other pages keep the 404 guard.

Sections follow spec 17 section 6.1 in document order; from 1024 px Identity,
Linked wallets, Also on 1694.io and the dispute link form the right column (a
two-row grid, so the document order never changes). Lists show the API's three,
then "All n" reads every page of `/entities/:slug/governance-actions` or
`/proposals` in place (there is no entity filter on the list pages yet). Funds
use `FigureBySource` with `chainLabel` for a reporter or the entity ("Figure
from …") and the stub of #502. A group-entity (no `proposals`/`funds` keys)
shows one block in their place and **no group link** until the group pages
exist (UI/UX 15). The band and claim (#511) and the Record tab (#505) are not
part of this page yet.

Verification: `pnpm test:entity-routes` uses the standalone production build,
checks redirects for GET/HEAD in every locale and bare, checks the six
unbuilt pages' localized 404/noindex responses and the profile's 200/308/404/503
against `scripts/entity-profile-fixture.mjs`, opens the shared not-found page,
and walks the profile (order and axe at 375 and 1280 px, profile to a
governance action and back) in a real browser. Build first with `NEXT_PUBLIC_NETWORK_ID=0
NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19460 pnpm build`. Unit tests cover URL
state, page frames, sitemap gating, navigation links and route-file parity.

### Entities directory (#503)

The published directory uses the existing `DirectoryFrame`, `SearchField`,
`SelectButton`, `StatePanel`, `Alert` and `Pagination`, and the entity card parts.
`getEntitiesPage` validates the public `/entities` response before rendering it.
The address is the only discovery-state store: search replaces history; filters
and pages push; every discovery edit starts on page one. Dropped parameters get
an on-page notice and a replace-only correction. Permissioned catalogue logos
use the selected theme. Unknown, zero and non-attributable awards stay distinct.

Run `pnpm test:entities-directory-browser` after `pnpm build` with
`NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19560`. Set `CHROME_BIN` and
`CYPRESS_BROWSER` to a local Chromium executable when needed. The runner owns and
stops a loopback API and production server, checks native keyboard opening and
Escape focus, and runs the Entities directory and network specs. Its 512/5-entry data and state
switches are in `scripts/entities-browser-fixture.mjs`; CI's archive fixture
uses the same handler. Screenshots are disposable Cypress outputs, not source.

The English directory is in the public sitemap; filtered addresses and draft
translations remain noindex. Entity profiles and their public Record tabs are published; owner and claim child pages remain guarded; dispute pages are anonymous and noindex. The five non-English catalogs contain unreviewed drafts;
community/Weblate approval remains [#523](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/523).

### Entity attribution on records (#506)

The governance action's **Where it came from** card starts with
`AttributedEntityLine`, labelled Entity, when `record.identity.entity` is not
null. The proposal detail uses its own `record.entity` immediately after the
title, labelled Submitted by. Neither derives an entity from a wallet link, a
vendor name, a funding group, or the proposal's linked action. A null entity
renders no wrapper, placeholder or spacing. The old identity-card claim
placeholder is removed.

`AttributedEntityLine` adapts the #500 API's status and tie basis to the #502
shared part. It selects only the permitted logo's light/dark asset, falling
back to the existing initials tile, and leaves entity names untranslated.
Existing Entity parts supply the translated labels, status, basis and complete
link names in all six locales; this change adds no strings.

Card-level singular attribution is an explicit input, not a guess:

- `CycleProposalCard.entity` supplies the entity its figures belong to.
- `CycleSummaryCards.figureEntities` maps the existing metric identifiers
  (for example `distributed_ada`) to singular entities; another metric is
  never attributed merely because one metric has an entity.
- These inputs select `FigureStub`'s `destination="profile"` variant. Missing
  attribution retains the generic directory call to action. Profile-page
  claim/wallet calls to action and badge-only cards are unchanged.

**Integration limits:** the current proposal-list and cycle-summary API
responses do not supply these singular card attributions, and their production
callers therefore do not pass these inputs yet. The component behavior is
implemented and tested, but live card routing remains pending an authoritative
card-attribution contract. Do not copy the funding group's identity into every
metric or fetch each detail record just to guess an aggregate attribution.
The profile route is now published by #504. No new action → entity → action
browser round-trip was run for this merge.

Local checks:

```sh
pnpm test --maxWorkers=6
pnpm typecheck
pnpm lint
pnpm format
pnpm build
```

### Raising an entity dispute (#513)

The anonymous `/cardano-treasury-funded-entities/<slug>/dispute` form posts only
subject, plain text and email to #509. It keeps failed submissions in memory,
shows the server retry time, and focuses a private reference on success without
changing public profile state. `?subject=other` is the integration address for
#511's declined-claim ownership entry, now linked with that subject. No unverified `claimId` is
sent. Draft translations remain subject to #523. See
[the consumer contract](../docs/implementation/513-entity-dispute.md).

### MBOs & Groups directory

After `pnpm build` (with `NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19478`),
run `CYPRESS_BROWSER=chrome pnpm test:mbo-directory` for the production Groups
journey (filter → PRAGMA → Back), clear/reset focus, 375/767/768/1536 column
checks, long German wrapping in both themes, recovery and streaming. The runner
owns loopback ports 19478/19479 and uses a test-only catalogue, never a
production database.

The directory consumes the counted public API response (legacy arrays remain
accepted during rollout), keeps filters in the URL and retains the unfiltered
inventory locally for instant filtering. Cards reuse the process identity and
cycle summary figure components. New directory chrome has draft translations in all six catalogs; full
translation and community review belong to #536. Curated source prose
is explicitly marked English. No design-only recipient is production seed data.

### Private entity claims (#512)

Claim starts stay disabled unless the frontend is built with
`ENTITY_CLAIMS_ENABLED=true`. Do not enable until #510 and #512
are verified on Preview; this flag does not enable backend email sending.
Existing claim links are hidden while the page is disabled.
The confirmation destination for the approved backend mail configuration is
`https://<site>/<locale>/entity-claims/confirm` (token and claim ID in its fragment,
never a query string). Confirmation remains reachable when new claims are off.
The browser removes the fragment immediately and waits for an explicit confirm.
Only the nonsensitive claim ID is retained in history state across sign-in; a
reload cannot replay a secret. The authenticated own-claim endpoint determines
already-confirmed and resend access. An unowned expired link reveals no claim.

Acceptance needs a real-wallet Preview check. Translations are drafts
pending #523 native review. See [the implementation contract](../docs/implementation/512-entity-claim-flow.md).

### Persistent DRep ballot (#641)

Spec 25 §3 replaces the device-local batch tick-list. `useBallot` shares one
server selection across queue, review and rationale routes. Ballot endpoints
require the current governance session, re-read DRep eligibility, and compare
`credential` with the session to reject a stale tab after an account switch.
Choices, rationale anchors, survey inclusion and ballot membership are saved
per role/credential/action. Removing membership keeps the choice. Conditional
removal after confirmation cannot overwrite a newer choice from another device.
Rationale text remains device-local; only its published reference follows the ballot.

The transaction cards use `drep-batch/plan`: `size`, live `maxTxSize`,
`overheadBytes` and ordered `voteBytes`. Per-vote bytes are the actual encoded
action/procedure and survey response; shared CBOR containers stay in overhead.
The browser does not implement a packing rule. A retained server plan is labelled
"about" during changes or failures and cannot be signed. The existing browser
wallet review/signing flow is reused; spec 25's all-at-once signing is #642.

The queue opens the ballot in the page with **Review ballot**, at every width.
Both detail routes use the dock; its ui-sdk modal is a bottom sheet below 1024px
and a 480px drawer above. A ResizeObserver reserves its actual height on the page,
including wrapped controls. Empty mobile ballots hide the dock but still show
removal notices.

Browser regression (no live wallet, submission or remote service):

```sh
CYPRESS_SPEC=VotingCenter/ballot.cy.ts node ../ci/run-browser-tests.mjs
```

Run the browser harness separately from `pnpm build`; both use `.next`.
