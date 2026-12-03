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
backend alone receives `CLAIM_MAIL_FROM_ADDRESS`, `CLAIM_MAIL_SMTP_HOST`,
`CLAIM_MAIL_SMTP_PORT`, `CLAIM_MAIL_SMTP_USER`, and `CLAIM_MAIL_SMTP_PASSWORD`
from `www-1694-claim-mail-secrets`. Full deploys refresh that Secret from the
scoped file; indexer-only deploys preserve the stored credentials.

The claim flow and its STARTTLS SMTP client land in #508. Do not enable live
claim mail before the message text is approved. Use `hello@1694.io` as a
Reply-To only once a monitored inbox or forwarding route has been verified.
After deployment, confirm Preview delivery in the sandbox only. For Mainnet,
use a controlled external inbox and confirm SPF, DKIM and DMARC pass before
allowing claimant traffic.
