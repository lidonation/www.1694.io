# Public entity Record (#505)

The Record lives at `/cardano-treasury-funded-entities/:slug/record`, beside
Profile, and reuses its public head. It reads `GET /entities/:slug/record`
anonymously, 24 entries per page, with a five-second timeout and no redirects.
`entityRecordSchema` mirrors the public templates in
`backend/src/entity-registry/entity-profile.contract.ts`; unknown templates
fail the read rather than publishing arbitrary private audit prose. New public
templates must update the backend allowlist, frontend mapping, locale keys and
contract tests together. The By column is always one of three translated labels;
unknown values fall back to Public record, never to an address or claimant name.

The existing Table supplies a semantic table from 768 px and a list below it.
Each mobile block has actual When / What changed / By labels. Long content wraps.
The sole built-from-public-record entry is represented by the dated nothing-changed
state, as on the Penpot board. A sole later change is not an empty state.

An optional **public** `reason` is rendered as React text with `translate="no"`,
`lang="und"` and preserved whitespace. The current public API does **not** expose
that field, wallet-link methods or wallet events. Private `entity_review_audit`
reasons/basis must not be joined into this UI: publishing reasons requires a
separate explicit public producer contract. Wallet producers (#516/#520) must
publish safe public events with their method/reason before this tab can show them.
No database mutation, event deletion or private endpoint is used here.

## Verification

- `pnpm test`: reader, states, pagination, literal reasons, page metadata, aliases,
  mobile labels and locale parity (six locales).
- `pnpm test:entity-routes`: production build plus anonymous loopback fixtures;
  Profile ↔ Record, GET/HEAD status/aliases in every locale, responsive table/list
  at 375/767/768/1280, both themes, axe, loading/retry/first-entry and pagination.
- Build with `NEXT_PUBLIC_NETWORK_ID=0 NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19460 pnpm build`
  before that browser suite. No live backend/wallet is contacted.

Translation drafts await native-speaker review in #523. Browser/theme checks are
not equivalent to a full manual screen-reader audit or pixel-perfect Penpot parity.
