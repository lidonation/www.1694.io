# Survey localization (#680)

English is the source for the CIP-179 survey interface. German, Japanese,
Swahili, Vietnamese and Simplified Chinese are drafts. This round covers
`surveyList`, `surveyDetail` (including `answerForm`), `surveyResults`,
`surveyResponses`, `surveyBuilder`, `surveyCancellation`, `surveyLinks` and
shared Voting Center role wording. It follows the
[Voting Center localization round](596-voting-center-localization.md) and
[Weblate baseline rules](470-weblate-baselines.md); neither baseline grows.

## Native review

After this reaches `release/2.0.0`, confirm the strings and glossaries are
available in [Weblate Interface](https://translate.2lovelaces.com/projects/1694-io/interface/).
Darlington coordinates reviewers using the
[reviewer register](../../frontend/scripts/weblate/reviewers.json) and the
[reviewer guide](../translating.md#becoming-a-reviewer). Use the key in the
Weblate Context field. Record the reviewer, date and Weblate approval evidence
here after review, or record the English wording check separately if source
approval is disabled. Corrections come back through Weblate's merge request.

| Language | State | Reviewer, date and evidence |
| --- | --- | --- |
| English | Pending source wording check | — |
| German | Pending native review | — |
| Japanese | Pending native review | — |
| Swahili | Pending native review | — |
| Vietnamese | Pending native review | — |
| Simplified Chinese | Pending native review | — |

## Review priorities

- Compare both 375 and 1280 px light language boards in [Penpot: 42 Surveys](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=803f9c8d-fdc0-81e3-8009-1768c6825fe5&page-id=7e98148d-9e0c-5b2e-817a-7b5a809b4b28). Start with list, detail, answer, review, results and builder. Survey titles, prompts and options stay as written, without a guessed element `lang`. Only the interface is translated.
- `surveyBuilder.pieces`, `.bytes`, `.labelBytes`, `.labelExternal`, `.size`
  and the corresponding limits refer to UTF-8 bytes, not characters. Hash
  input and the off-chain answer rationale can legitimately use characters.
- Compare `surveyResponses.exclusions`, `surveyDetail.reason`, and the answer
  review and outcome messages with [spec 26 §8.4](ui-ux/26-survey-module.md#84-the-invalid-cases-and-what-each-shows).
  Late submission, cancellation, a role not held when answering, a role lost
  at the close, and a sealed answer that failed to open are different states.
  A still-sealed submission is not an invalid answer. A skipped question is
  not the same as not submitting an answer, or voting Abstain on an action.
- In `surveyResults.weightingBanner`, keep the explicit statement that
  1694.io weighting is **not a CIP-179 result**, plus the measure and epoch.
  A provisional tally may change when roles are checked again at the close.
- Use the survey glossary entries for Keyholder (payment key) and Stakeholder
  (delegated stake key), not the names for wallet owners or voters in general.
  See the established DReps, Stake pools and Constitutional Committee terms.

The Responses interface translates codes. The API and CSV retain their
existing English descriptions for compatibility. Older API responses without a
code retain their existing description; an unrecognized new code gets a
localized generic reason. Automated checks do not replace native review.
