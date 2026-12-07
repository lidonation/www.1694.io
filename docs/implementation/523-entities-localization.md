# Entities translation review (#523)

The six catalogs are drafts. No language has been approved as part of this
change. Use the existing [reviewer register](../../frontend/scripts/weblate/reviewers.json)
and [Weblate screenshot workflow](463-weblate-screenshots.md). The Entities
suite supplies English source context at 375 and 1280 px for the directory,
profile, Record, claim and dispute. It does not cover every state; the
authenticated management dialogs still need screenshot and 375 px checks. The protected release `weblate_screenshots`
job uploads the screenshots; running a local capture does not upload anything.

## Reviewer brief

- Use the provisional directory term from `frontend/messages/glossary/<locale>.csv`
  consistently in the heading, breadcrumb and footer. Check that the term feels
  inclusive of people as well as organisations. Record any replacement in the
  glossary and update all three surfaces together.
- Read a linked-wallet card and its accessible name. The proof establishes
  control of the address that receives the deposit back, nothing else. Don't
  use words for verified, owner, submitter or author on the link; the
  [forbidden-word list](../../frontend/src/tests/i18n/walletLinkForbiddenTerms.json)
  holds each language's variants and a test rejects them. It stays out of the
  Weblate glossary, which presents every row as the agreed translation. Retain
  the disclaimer about writing or submitting the action.
- Review the public Record, requests for unlisted actions and manager changes.
  Review both the [confirmation email](../../backend/src/entity-claims/claim-mail-copy.ts)
  and the [decision emails](../../backend/src/entity-messages/entity-message-translations.ts)
  against the English source. These backend templates are not part of the
  frontend Weblate component. Record the approved locale and exact copy revision
  when signing off; don't enable delivery or mark a template approved before that.
- Leave names, descriptions, URLs, proposal/action titles, group-authored step
  names, reasons and Record values as written. “Funded” and “Not funded” on the
  sample profile are interface labels, not group-authored steps. The signing
  challenge and transaction metadata stay English. Staff review screens stay
  English and are not part of this review.
- Record each language's approval in Weblate before closing #523. For the backend
  copy, follow the [claim approval gate](../entity-claims-api.md#delivery-gate-and-handoff)
  and the decision email's locale/template approval gate separately.
