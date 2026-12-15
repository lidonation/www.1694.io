# Community feedback email

Feedback submissions and receipts work without email. The footer offers private follow-up only when the backend mail configuration and explicit copy approval are present. Link clicks open a page first; only an explicit confirmation or stop action posts the token. Do not enable provider click tracking/link rewriting or HTTP request-body logging for this flow.

## Enablement

1. Apply the backend migrations, including `CommunityFeedbackContacts1797001001000`. Use an isolated project and Mailtrap sandbox on Preview; do not test against community issues or addresses.
2. Provide these values via the environment's protected backend secret (`backend_env`), never frontend or public GitLab variables:
   - `COMMUNITY_FEEDBACK_MAIL_ENABLED=true`
   - `COMMUNITY_FEEDBACK_MAIL_TEXT_APPROVED=feedback-en-v1` **only after the team approves both English templates** in `backend/src/community-feedback/feedback-mail-copy.ts`. Do not reuse the claim copy approval. Bump the feedback version when changing approved wording.
   - `COMMUNITY_FEEDBACK_MAIL_SECRET` and `COMMUNITY_FEEDBACK_MAIL_WEBHOOK_SECRET`: separate strong random secrets, at least 32 characters. Keep the former stable for the lifetime of active contacts so new stop links remain valid.
   - `COMMUNITY_FEEDBACK_MAIL_PAGE_URL`: the matching site's absolute HTTPS `/en/feedback/updates` URL without a query or fragment.
3. Provision the existing [claim transport settings](claim-mail.md) for the backend. The SMTP transport is shared but the feature and text approvals are separate; Preview accepts only sandbox SMTP.
4. In the configured feedback GitLab project, enable an **Issue events** project webhook for the backend's `/footer/community-feedback/mail/event` URL (include the public API prefix where applicable), with the matching webhook secret. Keep TLS verification on. Only non-confidential issue `close` and `reopen` events are accepted; notes and body text are not retained or mailed.
5. In Preview, submit a test report without email, then one with a sandbox address. Confirm it, close and reopen its issue, replay one event, and stop updates. Confirm no email or tokens appear in the GitLab issue, dashboard telemetry, HTTP logs or public receipt. Check that the receipt stays readable with the transport unavailable.

## Delivery and retention

The backend worker claims queued mail at most once. Temporary or ambiguous SMTP failures do not retry status mail because the provider may already have accepted it; they do not affect the report or receipt. Verification can be requested again from the original footer receipt, using the browser's private in-memory resend key. Requests are limited to one every 20 minutes per contact and destination, up to four attempts per contact.

Verification links expire within 24 hours and are consumed once; unverified contacts are purged after 72 hours and verified contacts after 90 days. Stopping updates deletes the contact and pending deliveries immediately; a send already in progress may still arrive. The public receipt and metrics are independent of these records. Disable the feature flag to stop new collection and delivery without disabling receipts or opt-out.
