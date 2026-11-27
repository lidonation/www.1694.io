# GovTool dialogs (#284)

## Scope and contract

The username and keep-sign-in dialogs use the shared 2.0 Modal, Button, Field,
Badge and Alert. Existing modal props, username validation and request payloads
are unchanged. The validation still trims input and allows 1 to 30 lower-case
letters, digits, underscores and periods, with at least one letter and no initial
underscore or period. DRep verification still follows a successful username save.

The sign-in dialog calls the existing `useOAuth().createOAuth` mutation directly
with the payload formerly built by `storeJwtInOAuth`. This preserves cache
invalidation and the request while avoiding that wrapper's swallowed errors and
global toasts. Both dialogs catch save errors locally, keep the dialog/input and
allow retry. When GovTool answers a username save with a 4xx, the
failure says it did not accept the username (for example, already taken)
instead of claiming it did not respond. Synchronous in-flight guards block repeated submissions; close and
cancel are held until the pending request finishes. Declining never saves.

## Integration boundary

The server-held sign-in integration specified by #360 has not landed on the
release baseline `809878704`. This change does not implement or claim that
integration: the existing sign-in props and requests remain, including the
existing browser-held credentials. Do not treat the dialogs as release-ready
proof that the browser no longer holds GovTool credentials. Once #360 lands,
replace the old persistence adapter and modal props with its verified contract.
No endpoint has been guessed or created by this UI change.

English copy lives under `govToolSteps` in the message catalogs. Other catalogs
carry the same English values to preserve the project's key-parity contract;
translation remains in UI Build 5.12. Invalid-state instructions add length and
initial-character restrictions to the board copy so recovery covers the entire
existing validation rule.

## Design source

[Spec 04, section 10](ui-ux/04-wallet-and-ownership.md) and the seven GovTool
boards on Penpot file `567e025f-9099-812e-8008-f346ae1e37b3`, page
`7c27a93d-babd-5bb7-9874-eae83a13726c`, read through `get-page` on
27 November 2026. Username: default, invalid, saving, failed. Sign-in: keep,
saving, failed. Shared tokens, a 480px wallet modal and responsive action stacking
are reused. The modal owns its backdrop and focus, not the old blur wrappers in
the global context. No design source was edited.

## Verification

`frontend/src/tests/components/GovToolSteps.test.tsx` covers the validation
boundaries, linked and announced invalid state, request payloads, consent,
duplicate/dismissal guards, retained input and retry, DRep continuation, SDK
control discovery/input update and axe on every named state. Full frontend
Vitest, format, lint, application/Cypress type checks and production build pass.
Lint warnings already present elsewhere remain non-blocking.

Backend and queue format checks, lint, types, unit tests and builds also pass.
Database/Redis-backed end-to-end suites and live-wallet/GovTool requests are not
verified by this UI work.

For rendered verification, a disposable Vite harness imported the actual two
components, global token CSS, English catalog and cached Source Sans 3/Source
Serif fonts. Wallet/notification hooks and request services were replaced with
deterministic 900ms save fixtures, not real accounts. Chromium exercised both
components at 375 and 1280px in light and dark: default, username invalid,
pending, failed, input retention, keyboard containment, Escape during/after
pending and focus restoration. All eight combinations passed without page
errors or control overflow. Implementation screenshots were inspected; exact
pixel parity with a rendered Penpot export was not measured. The harness and
raw screenshots are removed after evidence is embedded in the handoff report.

Reproduce unit/static checks from `frontend` with `pnpm test --maxWorkers=6`,
`pnpm format`, `pnpm lint`, `pnpm typecheck` and `pnpm build`. The focused
component suite runs with `pnpm exec vitest run
src/tests/components/GovToolSteps.test.tsx --maxWorkers=2`.
