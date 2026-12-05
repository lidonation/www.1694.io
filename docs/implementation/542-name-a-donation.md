# Naming a donation: the dialogs

Implements [#542](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/542)
on `release/2.0.0`, against [Analytics spec 11 §5.2.3](../specs/ui-ux/11-analytics.md#523-the-flow)
and the boards of Penpot page `29 Naming a donor`. The API is
[#539](539-donor-naming-api.md); the donor line and the table are
[#541](541-donation-donor-lines.md). Translations remain #545 and My donations #543.

## Entry

`DonationNaming` wraps the Donations table on the Treasury analytics card (Tables view):

| Control                                            | Opens                                                                 |
| -------------------------------------------------- | --------------------------------------------------------------------- |
| **Is this yours?** / **Is one of these yours?**    | The naming dialog for that donation                                   |
| **Add your name** (the reader's own unnamed line)  | The naming dialog for that donation                                   |
| **Manage your name** (the reader's own named line) | **Remove a name**, until My donations (#543) offers the other changes |

Signed out, **Sign in** closes the dialog and starts the spec 04 sign-in with the
intent `{ kind: 'name-donation', reference }`; the same donation reopens after sign-in.
**Sign out / switch wallet** signs out, then asks for sign-in with the same intent.

## The dialog's states

| Board                                          | When                                                                                                                                                                                      |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sign in first`                                | No session, or a 401 that carries no refusal code (the session ended)                                                                                                                     |
| `this wallet did not pay`                      | `GET /donor-names/mine` lacks the donation, or `wallet_did_not_pay`                                                                                                                       |
| `no name to add yet`                           | `GET /donor-names/names` is empty. "Claim a DRep profile" shows only when the wallet registered a DRep                                                                                    |
| `choose the name and the donations`            | Names as a radio group; this wallet's donations as checkboxes. Another donation that already shows a name is disabled ("Change it in My donations"); the one opened from stays selectable |
| `the wallet already carries a name`            | The challenge response has `replacements`                                                                                                                                                 |
| `signed message` → `waiting for wallet`        | The server's message in a monospace block, unchanged; CIP-30 `signData` with the stake address                                                                                            |
| `named`                                        | `POST /donor-names` succeeded                                                                                                                                                             |
| `cancelled in the wallet`                      | `signData` code 3 (UserDeclined) or −3 (Refused). Nothing is posted                                                                                                                       |
| `a wallet that cannot sign a message`          | Any other `signData` failure, no wallet API (signing-file session), or "My wallet cannot sign with the stake key"                                                                         |
| `failed, another address signed`               | `another_address_signed`; the signer is read from the COSE_Key when possible                                                                                                              |
| `challenge expired`                            | `challenge_expired`                                                                                                                                                                       |
| `could not save`                               | Any other code at verification, including unknown ones. At the challenge step the same board says the challenge could not be issued                                                       |
| `script address` / `address with no stake key` | `script_address` / `invalid_address`                                                                                                                                                      |
| `Remove a name` → `removed`                    | One confirmation, `DELETE /donor-names/:reference`, no signature                                                                                                                          |

Every outcome that ends without a name says "Nothing was named" or "Nothing was changed".
Each new step is announced politely once. Focus is trapped by `Modal` and returns to the
control that opened the dialog. No path calls `signTx` or `submitTx`.

## Shared signing pieces

`frontend/src/components/signing/` holds the parts #518 (wallet links) uses too:
`SignedMessage` (badge, network, preview slot, exact message, expiry note), `OfflineSigning`
(download the exact challenge bytes as `challenge.txt`, the `cardano-signer` command, upload the
JSON it writes) and `walletSignature.ts` (`signChallenge`, `offlineProof`, `signerStakeAddress`).
The offline command uses `--cip30`, the CIP-8 structure wallets return and sign-in already verifies.

## After a name or a removal

The public Treasury read is cached for 60 s (`Cache-Control: public, max-age=60`), so a refetch
would show the old line. `showDonorName()` writes the holder's own line into every cached Treasury
period at once and invalidates the private `donor-names` queries (My donations, #543).
`GET /donor-names/names` and `/mine` now also return `href`, the public profile path the donor
line links (an entity's slug, not its ID), so the preview and the refreshed line link correctly.

## Strings

English only, in `donorNaming` and `signedMessage`. The keys join `pendingDonorTranslations` for
#545; other locales fall back to English.

## Verification

```sh
cd frontend
pnpm test src/tests/components/NameDonationDialog.test.tsx src/tests/components/DonationNaming.test.tsx src/tests/signing
pnpm test:treasury-browser   # after a production build; includes the journey at 375 and 1280 px
cd ../backend
QUOTA_TEST_DB_URL=… DONOR_NAMES_TEST_REDIS_URL=… pnpm test src/donor-names
```
