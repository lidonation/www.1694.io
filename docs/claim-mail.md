# Claim confirmation SMTP

The full deploy jobs read the protected, masked GitLab **file** variable
`CLAIM_MAIL_SMTP_CREDENTIALS`, scoped separately to `preview` and `production`.
Its contents are a JSON object with string fields `username` and `password`.
Do not add them to the repository, runtime env files, or CI logs.

| Deploy | SMTP endpoint | Credential |
| --- | --- | --- |
| Preview (protected ref) | `sandbox.smtp.mailtrap.io:2525` | Mailtrap Sandbox SMTP. Use synthetic claimant addresses and data only; the sandbox is shared. |
| Preview (unprotected ref) | Disabled | None |
| Mainnet | `live.smtp.mailtrap.io:587` | The 2 Lovelaces shared transactional relay for `postmaster.2lovelaces.io`. |

Both modes configure `1694@postmaster.2lovelaces.io` as the From address. The
backend, which sends claim confirmations, and the queue pods, which send the
other mail (#812), receive `CLAIM_MAIL_FROM_ADDRESS`, `CLAIM_MAIL_SMTP_HOST`,
`CLAIM_MAIL_SMTP_PORT`, `CLAIM_MAIL_SMTP_USER`, and `CLAIM_MAIL_SMTP_PASSWORD`
from `www-1694-claim-mail-secrets`. Full deploys refresh that Secret from the
scoped file; indexer-only deploys preserve the stored credentials.

The claim flow and its STARTTLS SMTP client land in #508. Do not enable live
claim mail before the message text is approved. Use `hello@1694.io` as a
Reply-To only once a monitored inbox or forwarding route has been verified.
After deployment, confirm Preview delivery in the sandbox only. For Mainnet,
use a controlled external inbox and confirm SPF, DKIM and DMARC pass before
allowing claimant traffic.

## Review decision outbox (#613)

Review mail is off by default. It reuses the Mailtrap STARTTLS settings,
not the confirmation email's text approval. An operator must not enable it
before #495 verifies the sending identity `hello@1694.io`, the monitored inbox,
and the plain-text layout. Preview uses Mailtrap Sandbox and synthetic data only.
This change does not alter the existing relay secret or deploy any setting.

The `entity-mail` queue job ([spec](specs/812-mail-queue.md)) requires all of the
following. When one is missing it sends nothing and gives the reason in its result:

- `CLAIM_MAIL_FROM_ADDRESS=hello@1694.io` explicitly, with valid SMTP settings.
  The current chart secret uses the shared relay address; arrange the verified
  identity with #495 before changing that configuration.
- `ENTITY_MAIL_ENABLED=true` and `ENTITY_MAIL_LAYOUT_APPROVED=v1`.
- `ENTITY_MAIL_TEXT_APPROVED`: a comma-separated allowlist of approval tokens
  in the form `locale:template_key:v1:<sha256>`. Approve each locale/key separately
  after human review of its subject, wording and field labels. The application
  derives the digest from the copy; changing approved words invalidates the token.
  From `queue-backend`, list candidate tokens locally after `pnpm shared` (this sends no mail):

  ```sh
  pnpm exec ts-node -e 'import { messageFields, messageLocaleSchema, type MessageKey } from "./src/governance-core/entity-messages/entity-message.contract"; import { approvalVersion } from "./src/mail/entity-message-copy"; for (const locale of messageLocaleSchema.options) for (const key of Object.keys(messageFields) as MessageKey[]) console.log(`${locale}:${key}:${approvalVersion(locale, key)}`);'
  ```

Managers use the language and verified address recorded on their approved claim;
existing rows default to English. A new claim alerts managers only after the
claimant confirms their address. Dispute outcomes are written to the outbox but
not eligible for delivery: the current dispute form does not verify address
ownership. Do not remove that filter until ownership can be tied to the exact
stored address. New decision features should call `EntityMessages.queue` with
their transaction manager and the recipient/value snapshot, not send SMTP inline.

Workers lock one eligible row at a time with `SKIP LOCKED`. SMTP retries begin at
30 seconds and cap at one hour. After 24 attempts (about 18 hours) a row is no
longer selected; it keeps `last_failure_code` for an operator to inspect.
Completed rows are not sent again; SMTP and SQL are not atomic, so a crash after
relay acceptance and before `sent_at` commits may result in a duplicate with the
same Message-ID. Outbox rows contain private data:
restrict DB access, and use only aggregate counts or the stable failure codes in
operational reports. Never export recipient addresses or message values to logs.
