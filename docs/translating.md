# Translating 1694.io

This guide is for people who help translate 1694.io. You do not need to write
code or use Git. Everything happens in a web page:
<https://translate.2lovelaces.com/projects/1694-io/>.

The site speaks English, German, Japanese, Swahili, Chinese (Simplified) and
Vietnamese. English is the original. Every other language starts with a draft,
and native speakers like you correct and approve it.

## 1. Sign up

1. Open <https://translate.2lovelaces.com/> and choose **Register**.
2. Sign up with your email address, or with GitHub, Google or GitLab.
   Lido Nation staff choose **Lido Nation staff**.
3. If you used email, confirm the address from the message we send you.
4. Agree to the contributor agreement the first time you translate.
   Your translations are published under the project's Apache 2.0 licence.

## 2. Find a string

1. Open the **1694.io** project, then the **Interface** component.
2. Pick your language. The page shows how much is translated and approved.
3. Choose what to work on:
   - **Unfinished strings** for anything empty or marked as needing edits.
   - **Translated strings** to check drafts. Most strings start as drafts:
     they read as translated but nobody has approved them yet.
   - **Search** (the magnifier) to find a word you saw on the site.
     The **Context** field shows where the string lives, for example
     `preferences.theme` is the theme row in the Preferences dialog.
4. Each string shows the English source on top and your language below.
   **Save and continue** stores it and moves to the next one.

If you are unsure, use **Suggest** instead of **Save**. A reviewer then picks the
best suggestion. Use the **Comments** tab to ask a question about a string.

## 3. Use the glossary

Some words always have one agreed translation, for example DRep, governance
action or stake pool. When a source string contains one of them, the
**Glossary** panel on the right shows the agreed term and an explanation.

- Use the agreed term exactly as shown.
- If you think the agreed term is wrong, do not just use another one. Leave a
  comment on the glossary term (component **Glossary**) so the team can change
  it everywhere at once.

## 4. Placeholders and plurals

Text inside curly braces is filled in by the site. Copy it unchanged.

- `{name}` or `{query}` is replaced by a value. Keep it, and move it to where it
  belongs in your sentence.
- `<b>…</b>` style tags mark formatting. Keep the tags and translate only the
  words between them.

Plurals look like this:

```text
{count, plural, one {# DRep} other {# DReps}}
```

- Keep `{count, plural,` and the words `one`, `other` exactly as they are.
- Translate only the text inside each inner pair of braces.
- `#` is where the number appears. Keep it.
- `other` is required in every language. Some languages need only `other`
  (Japanese, Chinese, Vietnamese); German and Swahili use `one` and `other`.

This is how the site writes that string today. German keeps both forms:

```text
{count, plural, one {# DRep} other {# DReps}}
```

Japanese has only `other`, and moves the number:

```text
{count, plural, other {DRep #件}}
```

Weblate checks this structure. If a brace, `other` or a placeholder is missing,
Weblate keeps your text but marks it **Needs editing**, not translated, and the
**Things to check** panel says what is wrong. Fix it and save again.

## 5. Approval

Every language has a reviewer group of native speakers. A reviewer reads each
string and marks it **Approved**.

- "Translated" means someone wrote a translation, maybe a machine draft.
- "Approved" means a native-speaking reviewer has read it and agrees.
- Anyone signed in can translate and suggest. Only reviewers can approve, and
  only in their own language.
- Weblate keeps the history of who changed and approved each string, and when.

### Becoming a reviewer

Reviewers are invited by the 1694.io team. If you have been asked to review:

1. Sign up as in step 1, accept the contributor agreement, and read this guide.
2. Send your Weblate username to the person who invited you.
3. When we confirm, your language page shows **Approve** on each string.
   You can approve only your own language.

Read these with particular care:

- "Did not vote", "Abstained" and "Counted as Abstain" are three different
  things. Keep them clearly different in your language.
- Each public-rationale sentence stays one sentence.
- Keep the difference between a chain record and the DRep's own words.
- The names of the voting bodies and the governance action types.
- On MBOs & Groups, "group", "project", "programme" and "administrator"
  are four different words. The glossary shows the agreed word for each. Group
  names and step names such as Round 1 stay as published.

English is the original language. Its reviewer checks the English wording, and
can approve English strings only after the 1694.io team switches on source
review in Weblate.

## 6. When your translation reaches the site

You do not need to do anything after saving. Weblate collects the changes and
opens a merge request on the 1694.io repository, one commit per language. The
team merges it after the automated checks pass, and the next site release
carries your translation.

New English strings appear in Weblate a few minutes after the developers add
them, already drafted for every language and waiting for review.

## Questions

Ask in the string's **Comments** tab, or contact the 1694.io team at
<hello@1694.io>.

## Proposal interface copy

Proposal pages use the six shared `frontend/messages/<locale>.json` catalogs.
`proposalGroups` holds fixed interface descriptions and decision explanations;
`useFundingGroupCopy` uses these only while the group slug and English source
still match. Updated or unknown source records stay as written. Group names,
cycle labels, step names, proposal titles and comments are not translated.

Run `pnpm test:proposal-locales-browser` in `frontend` for six-language detail,
group-frame and poll-review reflow checks. `WEBLATE_CAPTURE=1` runs the proposal
screenshot suite instead, at 375 and 1280 px. Both use a capture-only production
fixture; do not reuse that build for production. The shared `pnpm capture:weblate`
workflow adds these contexts to the existing manifest and validates visible key
associations before upload. This does not mark drafts reviewed or approve any
language. Native review and the protected screenshot upload remain human steps.
