# Ongoing workstreams

Edit `workstreams.en.json` to update the English section on `/learn/cip-1694`.
It is intentionally shown in English in every locale, with an original-language note.
Keep the seven headings in their existing order; items appear in file order.

Each item needs `workstream`, `group`, `detail`, `status`, at least one labelled
HTTPS `source`, and an ISO `checked` date. `compiled` is the compilation date,
not a claim that every source was checked that day. Do not advance `checked`
unless the underlying source was read. Dates cannot be after `compiled`.
Allowed badges: In force, Enacted, Expired, Replaced, Proposed, Open, Merged,
In progress, Not found. “Merged” refers to a source PR, not CIP activation.

`group` is a slug in `groups.json`, or `{ "name": "…", "address": "https://…" }`
for an independent carrier without a directory/funding record. Do not copy a
registered group's identity into a workstream. Carrier names without a published
internal page remain plain text. Add `page` to a registry record only when that
`/cardano-mbos-groups/<slug>` route is implemented; never introduce a dead link.
The registry supports `projectOf` references and a local `logo` path; do not add
unverified logos. #369's eventual funding-group data should replace this minimal
identity registry, not introduce a second copy of it.

`attributionNote` makes uncertain attribution or a limited search explicit.
An action author, administrator or submitting organisation is not necessarily
its carrying group. Do not replace an unknown carrier with a design placeholder.
Resolve the Critical Integrations V2 carrier, other explicitly unverified
carriers, and the Leios guardrails “Not found” check before content sign-off.

Run `node scripts/validate-workstreams.mjs` from `frontend` before committing.
`pnpm build` runs that same validation before Next builds. The page also parses
its data at import time. Bad source URLs, missing fields, unknown statuses,
unknown slugs, invalid dates, cyclic parent groups, copied registered identities
and reordered sections fail validation. The renderer uses the same normalized
carrier records as the validator, including optional local logos.

## First compilation provenance

- The original 27 rows come from the 17 November 2026 Penpot compilation;
  cached design revision 560 and the current spec 03 §6.2 preserve that baseline.
  Latest revision 1933's carrying-group examples are illustrative, not evidence.
- Fifteen additional rows come from issue #268's 21 November table.
- Mainnet Koios `proposal_list` was read on 27 November 2026. All governance
  action IDs in the file were matched against that response; enactment/expiry
  epochs were checked. Catalyst's proposed managing-entity action is **Expired**
  at epoch 626, not still Proposed. Its outcome is not described as enacted.
- Open CIPs PRs were read via GitHub's public API on 27 November. The three
  merged-text rows link their original PRs and distinguish merge from CIP status.
- All first-content source links returned HTTP 200 on 27 November. Link
  availability alone does not verify the accuracy of the linked content.
- Sources not substantively rechecked keep their historical `checked` date;
  the Leios public-testnet claim still needs a fresh substantive check.

Upkeep is editorial: whoever changes the content verifies its sources and dates
in the same MR. No Lido Nation content-owner role is implied.
