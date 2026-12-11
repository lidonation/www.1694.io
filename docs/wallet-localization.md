# Wallet and account language review

[Work item #286](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/286)
tracks the Phase 5 message implementation and the separate community review.
English is the source; German, Swahili, Vietnamese, Japanese and Simplified
Chinese are draft translations, **not native-speaker approvals**.

## Implementation boundary

The catalogs cover `walletMenu`, `walletSignIn`, `cardanoSigner`, `govToolSteps`,
`walletSession`, `ownership`, `delegationReview`, `transactionResult`,
`delegationResult`, `unsavedChanges` and `sessionEnded`.

The current sign-in implementation uses CardanoSigner JSON, not an uploaded
login file ([#276](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/276)).
Translate its signing instructions and recovery text; never translate command
flags, COSE field names, executable names, wallet names, addresses, IDs or hashes.
The existing account-menu catalog retains its `walletMenu.loginFile` key and
wording; review that terminology alongside the current CardanoSigner flow. The
menu uses “Sign out / switch wallet” for wallet sessions and “Sign out” for
sessions without a connected wallet.

Keep “Connection”, “Signature · no fee” and “Transaction · network fee” consistent
within each language. A free message signature is not a transaction. Deposits
remain refundable, and an unconfirmed transaction may still succeed: translations
must not invite a second submission before checking its status.

## Review record

No community reviewer has been supplied for this work. Leave this work item open
until each language has a named reviewer, review date and corrections/evidence.
Do not treat automated checks, screenshots or these drafts as language approval.

| Language | Reviewer | Date | Language-only correction MR / screenshots |
| --- | --- | --- | --- |
| English | Pending | Pending | Pending |
| German | Pending | Pending | Pending |
| Swahili | Pending | Pending | Pending |
| Vietnamese | Pending | Pending | Pending |
| Japanese | Pending | Pending | Pending |
| Simplified Chinese | Pending | Pending | Pending |

For each community review, create one correction MR into `release/2.0.0` that
changes **only that language's message file**. Put screenshots from the running
site in that MR's description, alongside the reviewer's name and date. A
maintainer records the same attribution in #286 after review. The shared initial
implementation and tests do not replace those language-only correction MRs.
External review requests must be sent by a Lido Nation human.

## Verification and review walk-through

From `frontend/`, run `pnpm test --maxWorkers=6` for catalog parity, interpolation,
fee-label consistency and rendered wallet-screen checks. The six-language Cypress
spec is `cypress/e2e/Locales/walletMessages.cy.ts`; it runs against the built site,
checks sign-in and local signing at 375 px, and captures screenshots.
For the delegation gallery, start `pnpm dev` and run
`pnpm exec cypress run --config-file cypress.dev.config.ts --spec cypress/dev/walletMessages.cy.ts`.
That fixture walks review, offline signing and four outcomes in each language
without submitting transactions. Browser-owned file-picker text follows the
browser language, not the site message catalog.

Review sign-in (including all errors), CardanoSigner local signing, session-ended
and changed-account notices, all account-menu variants, ownership and unregistered
DRep states, GovTool username/sign-in, delegation review/signing/results, and
unsaved note/profile confirmation. Check 375 px and desktop, especially German
and Vietnamese, including translated accessible labels and scrollable content.
Use fixture transactions only; do not sign or submit real transactions to review
copy. Real-wallet Preview verification remains in
[#287](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/287).
