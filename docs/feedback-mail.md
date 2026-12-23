# Community feedback email

Feedback submissions and receipts work without email. The footer offers private follow-up only when the backend mail configuration and explicit copy approval are present. Link clicks open a page first; only an explicit confirmation or stop action posts the token. Do not enable provider click tracking/link rewriting or HTTP request-body logging for this flow.

## Enablement

1. Apply the backend migrations, including `CommunityFeedbackContacts1797001001000`. Use an isolated project and Mailtrap sandbox on Preview; do not test against community issues or addresses.
2. Provide these values via the environment's protected backend secret (`backend_env`), never frontend or public GitLab variables:
   - `COMMUNITY_FEEDBACK_MAIL_ENABLED=true`
   - `COMMUNITY_FEEDBACK_MAIL_TEXT_APPROVED=feedback-en-v2` **only after the team approves both English templates** in `packages/mail/src/feedback-mail-copy.ts`. Do not reuse the claim copy approval. Bump the feedback version when changing approved wording.
   - `COMMUNITY_FEEDBACK_MAIL_SECRET` and `COMMUNITY_FEEDBACK_MAIL_WEBHOOK_SECRET`: separate strong random secrets, at least 32 characters. Keep the former stable for the lifetime of active contacts so new stop links remain valid.
   - `COMMUNITY_FEEDBACK_MAIL_PAGE_URL`: the matching site's absolute HTTPS `/en/feedback/updates` URL without a query or fragment.
3. Provision the existing [claim transport settings](claim-mail.md); the chart gives them to the backend and the queue pods. The SMTP transport is shared but the feature and text approvals are separate; Preview accepts only sandbox SMTP.
4. In the configured feedback GitLab project, add a project webhook for the backend's `/footer/community-feedback/mail/event` URL (include the public API prefix where applicable), with the matching webhook secret. Enable **both** the **Issues events** and the **Confidential issues events** triggers: reports are filed as confidential issues, and GitLab sends those only through the second one. Keep TLS verification on. Only issue `close` and `reopen` events are used; notes and body text are not retained or mailed.
   The bot needs a role that can create and read its own confidential issues and set labels (Reporter or higher). Without it reports lose their label or stay in "checking".
5. In Preview, submit a test report without email, then one with a sandbox address. Confirm it, close and reopen its issue, replay one event, and stop updates. While the issue is confidential, the receipt and the email must give its number and no link; make it public, close it again, and check that the link appears. Confirm no email or tokens appear in the GitLab issue, dashboard telemetry, HTTP logs or receipt. Check that the receipt stays readable with the transport unavailable.

## Delivery and retention

The `feedback-mail` queue job ([spec](specs/812-mail-queue.md)) claims queued mail at most once. Temporary or ambiguous SMTP failures do not retry status mail because the provider may already have accepted it; they do not affect the report or receipt. Verification can be requested again from the original footer receipt, using the browser's private in-memory resend key. Requests are limited to one every 20 minutes per contact and destination, up to four attempts per contact.

Verification links expire within 24 hours and are consumed once; unverified contacts are purged after 72 hours and verified contacts after 90 days, by the `feedback-expiry` job, which runs whether or not mail is switched on. Stopping updates deletes the contact and pending deliveries immediately; a send already in progress may still arrive. The receipt and metrics are independent of these records. Close an unwanted report instead of deleting its issue: a deleted issue leaves the visitor totals out of date. Disable the feature flag to stop new collection and delivery without disabling receipts or opt-out.

## Spam protection

Reports stay paused until `COMMUNITY_FEEDBACK_TURNSTILE_SITE_KEY` and `COMMUNITY_FEEDBACK_TURNSTILE_SECRET` are set as protected CI variables for the environment, next to the bot token. Use one Cloudflare Turnstile widget per site, limited to its hostname, so a Preview secret never works on Mainnet. The deployment stops if only one of the two is set.

Before a report is saved, sent to GitLab or counted against the 30 an hour, the backend checks the hidden field, the signed form token (3 seconds to 2 hours old), the link limit of 3 and then Turnstile. If Turnstile cannot be reached the report is refused with a retry; the check is never skipped. A warning is logged when Turnstile is unreachable or rejects our secret.
