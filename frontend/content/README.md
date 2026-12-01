# Ongoing workstreams

Edit `workstreams.en.json` to update the English section on `/learn/cip-1694`.
It is intentionally shown in English in every locale, with an original-language note.
Keep the seven headings in their existing order; items appear in file order.

Each item needs `workstream`, `group`, `detail`, `status`, at least one labelled
HTTPS `source`, and an ISO `checked` date. `compiled` is the compilation date,
not a claim that every source was checked that day. `checked` is the UTC date
of the substantive source review and cannot be after `compiled`. Neither date
is a publication date. The CIP reader’s separate “Source last changed” and
“Last fetched” dates describe the CIP document, not these workstreams.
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
its carrying group. Keep unknown attribution explicit; never use a design
placeholder as evidence.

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
- The original “Not found” note for Leios guardrails described the limited
  17 November search. The later evidence check narrows it to the enacted text.
- Rows not substantively rechecked keep their historical `checked` dates.

## Release sign-off

1. In the content MR, list each reviewed assertion and its primary source. Read
   the relevant passage or on-chain action and record what it establishes and
   what it does not. A successful link response is not a content check.
2. Keep the source’s historical qualifiers and distinguish proposal, enactment
   and delivery. Narrow negative findings to the material actually searched.
   Attribute only the role the source establishes. Update `checked` only for
   rows reviewed, and set `compiled` to the date of the revised compilation.
3. Before launch, have a named content reviewer confirm the evidence, wording
   and remaining uncertainties in the MR. Record their name and actual review
   date there; leave sign-off pending until they confirm. This is a release
   review, not a permanent Lido Nation ownership assignment.
