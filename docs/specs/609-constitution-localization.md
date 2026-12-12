# Constitution localization (#609)

`frontend/messages/<locale>.json` supplies the Constitution interface under
`constitution.reader`; the existing `constitution.ledger` notices are part of
the same review. The browser never translates on-chain data. Version names,
headings, hashes and IDs retain their original text and English language markup.
Dates use the reader's existing long UTC locale formatter.

## Native review — required before merge

Use the [translation workflow](../translating.md) and the
[Constitution design, section 10](ui-ux/13-constitution.md#10-languages).
The [Interface component](https://translate.2lovelaces.com/projects/1694-io/)
normally imports from the release branch. While this MR is unmerged, review the
`constitution.reader` and `constitution.ledger` catalog diffs on the MR branch;
a Lido Nation maintainer can coordinate a pre-merge review in Weblate if a
staging component is available. Do not treat imported or translated status as
approval. Do not merge drafts merely to import them.

| Locale | Reviewer | Approval date | Status |
| --- | --- | --- | --- |
| German | Not assigned | — | Pending |
| Swahili | Not assigned | — | Pending |
| Vietnamese | Not assigned | — | Pending |
| Japanese | Not assigned | — | Pending |
| Simplified Chinese | Not assigned | — | Pending |

Review ICU messages at zero, one and several, plus picker status, dates,
repeated link names, comparison cues and glossary terminology. Check the
reader and comparison at 375 px in German, and the one-line heading at
1280 px in Japanese and Chinese. Record the reviewer, date and approval link
for each locale on #609. No reviewers were contacted or assigned.
