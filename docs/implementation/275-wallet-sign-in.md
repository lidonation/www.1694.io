# Browser-wallet sign-in (#275)

## Contract

`CardanoMeshProvider.connect` still accepts a wallet-name string. New callers can pass
`WalletConnectOptions` with `walletName`, `onProgress`, and an `AbortSignal`.
Progress distinguishes `connecting`, `signing` (with the actual stake address), and
`verifying`. Failed wallet authentication carries a typed `WalletAuthOutcome`:
declined (including the step), wrong network (actual and expected CIP-30 network IDs),
verification failed, generic failure, or cancelled. These survive both context boundaries.

The signed message, reward-address selection, signature/key payload, and backend login
request are unchanged. Mesh's pinned enable-error envelope is decoded only to recover
its CIP-30 refusal code; declining never retries permission without extensions.

Cancellation releases application authentication immediately, even while an extension
prompt or the verification request is unresolved. Late results cannot store a token,
update context, or clear a newer wallet. The site cannot dismiss the extension's own UI.

## UI and design

The single `UserLoginModal` replaces the wallet-list modal and its enum/state/callers.
`WalletRow` is shared for #282. It lists only advertised CIP-95 wallets and deduplicates
names. Success closes the modal without navigating and shows the actual address/network;
the notice disappears on sign-out. All visible copy lives in message catalogs.

Reference: [Wallet and account, page 13](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=7c27a93d-babd-5bb7-9874-eae83a13726c), read live on 27 November 2026,
and [spec 04](../specs/ui-ux/04-wallet-and-ownership.md), sections 2–4.
Readback covered choose/no-wallet/connecting/signature-requested/declined/failed/wrong-network
and signed-in notice boards, including the 375px chooser. No design source was edited.
The implemented view was rendered and inspected separately; exact native-Penpot pixel
parity is not claimed.

The Phase-1 Modal, Button, Badge, Alert, and NetworkLabel are reused. Wallet-only frame
options preserve existing modal defaults. Below 768px the card uses the viewport minus
16px per side and actions stack; from 768px the card is 480px. Browser scrollbar gutters
reduce the available layout viewport. Title focus recovers when a state removes the
focused control; UI SDK retains responsibility for trapping and restoring focus.

## Scope decisions

- CIP-30 reports mainnet versus testnet, not Preview versus Preprod. Wallet network 0 is
  explicitly labelled “Testnet (Preview or Preprod)”; it is not guessed to be Preview.
- The checkbox is visual state only (#277). Login-file upload/create behavior is retained,
  not redesigned (#276). English defaults are present in all catalogs for key parity;
  translations/community review remain #286.
- The project requires UI SDK, rather than a new native-dialog implementation. Missing
  `.claude/docs/project-constitution.md` and `.claude/docs/specs/` were not invented;
  the current ticket, checked-in UI spec and release stack decisions govern this work.
- No schema, dependency, secret, deployment, signing algorithm, or backend change.

## Verification

Frontend commands: `pnpm format`, `pnpm lint`, `pnpm typecheck`,
`pnpm test --maxWorkers=6`, and `pnpm build`.

Retained Vitest coverage: `walletSignIn.test.ts`, `AuthContext.test.tsx`,
`WalletSignInModal.test.tsx`, and existing shared `Modal.test.tsx`.
Both `cypress/e2e/WalletConnection/` specs use injected wallet APIs, not a real extension;
they are restored to the active inventory. Browser checks cover the real Mesh adapter,
both refusal shapes, both decline steps, wrong network, verification failure, success,
cancel without an extension response, title/transition focus, Tab containment, focus
return, 375/767/768/1280px sizing and stacked mobile actions.

Run the wallet specs against a local Preview-configured frontend (`NEXT_PUBLIC_NETWORK_ID=0`):

```sh
pnpm exec cypress run --config-file cypress.dev.config.ts \
  --config 'baseUrl=http://127.0.0.1:3275,specPattern=cypress/e2e/WalletConnection/*.cy.ts,retries=0'
```

Chromium also rendered light/dark chooser states and the signing/declined screens with
an actual-length stake address. Real Eternl signing, native screen-reader behavior and
production acceptance remain #287. Automated accessibility checks are not a WCAG audit.

Remote CI is not manually triggered or watched. Routine deployment jobs are shared with
the release: operators run `app-preview`/`production` only in the appropriate rollout;
this MR does not deploy or submit any transaction.
