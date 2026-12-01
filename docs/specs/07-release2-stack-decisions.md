# Release 2.0 stack decisions

| | |
| --- | --- |
| Decided | Darlington, 21 November 2026 |
| Target | `release/2.0.0` (`frontend`, `backend`, `queue-backend`) |
| Builds on | [`06-release2-dependencies.md`](06-release2-dependencies.md) (versions and removals of 18 November), [`ui-ux/03-design-system-and-shell.md`](ui-ux/03-design-system-and-shell.md) (tokens and components) |
| Tickets | [#398](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/398), [#399](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/399), [#400](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/400), [#401](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/401), [#402](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/402) |

Spec 06 brought every package to its current version. This document records what 2.0 keeps, replaces and removes, after a review of the stack on 21 November 2026. Where it changes a rule in spec 06, it says so. A rule here applies to new and changed code from the day it lands. Existing code moves over in the tickets named.

## 1. Decisions

| # | Area | Decision | Enforced by |
| --- | --- | --- | --- |
| S1 | Components | New UI is built with ui-sdk (`@ui-sdk/react`, `@ui-sdk/core`), as AGENTS.md already says. MUI 9 (`@mui/material` 9.5) stays only for screens that have not been redesigned yet. Each redesign ticket moves its screen off MUI | Review; S5 lint |
| S2 | MUI X | Not used in 2.0, in any tier. Tables, data lists and charts are built to [spec 03 section 3](ui-ux/03-design-system-and-shell.md#3-components) with semantic HTML, ui-sdk and token utilities. Our tables are server-sorted and server-paged, so MUI X's grid features solve nothing we have. Revisit only if a screen needs large client-side datasets. Even then, only the MIT community packages, never Pro or Premium (commercial licence and telemetry) | S5 lint (`@mui/x-*`) |
| S3 | MUI Lab | `@mui/lab` has no stable release (npm `latest` is `9.0.0-beta.10`). It supplied only the DRep timeline and was removed after the Timeline tab was rebuilt ([#402](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/402) after [#329](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/329) and [#330](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/330)). No new imports | S5 lint, `muiLabRemoval.test.js` |
| S4 | Styling | Tailwind 4 with the generated token CSS (`tokens.css`, `typography.css`) is the only styling system. Sass is removed. Colours, spacing and type come from roles and `type-*` utilities, never hex values (frontend README, "Design tokens"). The MUI theme reads the same role variables | Review |
| S5 | Emotion | Banned in new and changed code: the `sx` and `css` props, `styled` and `keyframes` from `@mui/material`, `@mui/material/styles` or `@mui/system`, and any `@emotion/*` import. `frontend/eslint.emotion-ban.mjs` rejects them, together with `@mui/lab` and `@mui/x-*`. Files that already used them are listed in `frontend/eslint.emotion-legacy.mjs`. That list only shrinks: a redesign deletes its files from it, and nobody adds to it. The Emotion packages stay installed while any MUI component remains, because MUI needs them at runtime (spec 06 R3). Deleting them is the last step after MUI is gone | ESLint, `emotionLegacyList.test.js` |
| S6 | Small packages | `react-copy-to-clipboard` becomes `navigator.clipboard` through `handleCopyText`. `lodash` becomes native code (`isJsonEqual` for the one deep comparison). `framer-motion` becomes `motion` (the renamed package, `motion/react`, same version) | [#398](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/398) |
| S7 | Cardano (frontend) | `@emurgo/cardano-serialization-lib-asmjs` is deprecated and removed. MeshSDK (`@meshsdk/core` 1.9 and its ecosystem packages) builds and reads every transaction, certificate, address and anchor. Spec 06's Cardano rule still applies: same on-chain meaning, fixtures pinned before the switch, nothing submitted from tests. The backend's `cardano-serialization-lib-nodejs` is not covered by this decision | [#401](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/401) |
| S8 | Package manager | pnpm replaces Yarn 1 Classic in all three packages. **Amends spec 06**, which kept Yarn 1.22.22 | [#399](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/399) |
| S9 | Unit tests | Vitest replaces Jest in all three packages. This matches the ui-sdk skill's test setup. Cypress stays for browser tests. **Amends spec 06 and AGENTS.md**, which describe Jest | [#399](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/399) |
| S10 | Backend validation | Zod 4, the same major as the frontend, is the backend's only validation library. Joi, class-validator and class-transformer are removed. Every request body, query and parameter is validated through a Zod pipe. Today's class-validator decorators never run, because no `ValidationPipe` is registered | [#400](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/400) |
| S11 | Beta packages | `@ui-sdk/*` beta is accepted, pinned to one exact version for both packages. No other beta package ships in 2.0 (S3) | Review |

Unchanged from spec 06: Next keeps Webpack for the Cardano/WASM build (revisit after S7 if the WASM settings are no longer needed). TypeScript stays on 6.0.3 until the ESLint parser supports 7.

## 2. Order of work

Each step lands in its own merge request into `release/2.0.0`. Steps 3 and 4 can run side by side.

| Step | Ticket | What | Why this order |
| --- | --- | --- | --- |
| 1 | [#398](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/398) | This spec, S6, Sass removal, the S5 lint rule | Stops new code adding to the work below |
| 2 | [#399](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/399) | pnpm and Vitest (S8, S9) | Rewrites lockfiles, test config and CI, so it goes before other dependency work. Blocks the CI jobs in [#368](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/368) and [#366](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/366) |
| 3 | [#400](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/400) | Backend Zod (S10) | Before the API tickets that validate on the server: [#301](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/301), [#302](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/302), [#340](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/340), [#342](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/342), [#343](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/343), [#359](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/359) |
| 4 | [#401](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/401) | Frontend Mesh (S7) | Before the wallet screens are rebuilt: [#276](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/276), [#282](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/282), [#283](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/283), [#316](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/316), [#334](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/334). Real-wallet checks are in [#287](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/287) |
| 5 | Redesign tickets | Move screens off MUI and Emotion (S1, S5), deleting their files from the legacy list | As each screen is rebuilt |
| 6 | [#402](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/402) | Remove MUI Lab (S3) | After the Timeline tab, [#329](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/329) and [#330](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/330) |

## 3. How to check

- `cd frontend && yarn lint` (`pnpm lint` after step 2) reports 0 errors. A new file with `sx=` or `import styled from '@emotion/styled'` fails.
- `frontend/eslint.emotion-legacy.mjs` gets shorter over the release and never longer: `git log -p` on it shows only deletions after #398.
- No `lodash`, `framer-motion`, `react-copy-to-clipboard` or `sass` in `frontend/package.json` after step 1. No `@emurgo/cardano-serialization-lib-asmjs` after step 4. No `joi`, `class-validator` or `class-transformer` in `backend/package.json` after step 3. No `yarn.lock`, Jest or ts-jest anywhere after step 2. No `@mui/lab` after step 6.
