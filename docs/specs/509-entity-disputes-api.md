# Entity disputes API (#509)

Target: `release/2.0.0`. Implements [#509](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/509), against [Entities section 7.4](ui-ux/17-entities.md#74-disputes). The form is separately scoped to #513.

## Submission

`POST /entities/:slug/disputes` needs no sign-in. Existing same-origin protections apply, including the configured Origin header. A valid session records its stake account; missing, expired, revoked or forged cookies are anonymous. Client-supplied identity and state are stripped.

```json
{
  "subject": "wrong_detail",
  "text": "What is wrong and how it can be checked",
  "email": "person@example.org"
}
```

Subjects: `wrong_managers`, `wrong_detail`, `wrong_wallet`, `wrong_attribution`, `other`. Text is nonblank, at most 10,000 UTF-16 units, and permits tabs/newlines but not other ASCII control characters or malformed Unicode. Email is validated and at most 254 units. JSON and form bodies are capped at 32 KiB before parsing. No HTML or Markdown is interpreted: input is stored literally and free-text reviewer fields are HTML-escaped. This follows the ticket's explicit markup test where it conflicts with “refuse markup.” Display the result as text, never as trusted HTML; entities such as `&lt;` are part of the escaped response contract.

Success: HTTP 201, exactly `{ "reference": "dsp_<uuid>" }`, `Cache-Control: no-store`. There is no public read-by-reference route or public dispute count/flag. No submission or closure writes the public Record, changes entity status/provenance, or alters public directory/profile queries.

## Quotas and client identification

Sliding window: five accepted submissions per client and 20 per entity in 60 seconds, scoped to the deployment network. Slug aliases share an entity bucket. PostgreSQL transaction advisory locks serialize admission; both quota events and the submission commit together. Rejected requests do not consume either budget. HTTP 429 supplies `Retry-After` seconds and `retryAfterSeconds`. Expired events are removed on successful submissions; raw IP addresses are never stored. Client quota events store an HMAC-SHA256 digest keyed with the deployment's `JWT_SECRET`, so a stored bucket cannot be brute-forced back to an address; rotating that secret only resets open quota windows. An IPv6 client is bucketed by its /64, since one host usually controls the whole prefix; IPv4 stays per address.

By default, the socket peer identifies the client. `ENTITY_DISPUTE_TRUSTED_PROXIES` optionally lists comma-separated deployment-owned IPs/CIDRs. Enumerate only actual ingress hops; never trust arbitrary internet clients. IPv4-mapped addresses and equivalent IPv6 spellings normalize before hashing. Walk `X-Forwarded-For` right-to-left only across explicitly trusted hops, stopping at the first untrusted IP. The public edge (a trusted hop outside the private networks) is passed once: the address it wrote is the client, even one in a trusted range, because Cloudflare Workers call from Cloudflare's own ranges. Spoofed leftmost entries cannot change that identity. Missing/malformed forwarding from a trusted peer fails closed (503). A malformed list or `/0` entry fails environment validation at boot. This does **not** change Express's global trust-proxy setting.

Before deploying behind a proxy, operators must set the narrow trusted-ingress list and smoke-test two actual clients. Without it, peers behind that proxy safely share one quota (as clients behind a NAT do). No live infrastructure or proxy configuration was changed in this implementation.

## Private review

All routes use #507's `EntityReviewerGuard`, deployment allow-list and network. Non-reviewers get the same 404 shape as an absent route, before request validation. Responses are `no-store`.

| Method | Route                                      | Input / response                                                                                                                                                      |
| ------ | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/entity-review/disputes`                  | `state=open\|closed` (default open), `page` (1–1,000,000), `pageSize` (1–100, default 24). `{data,page,pageSize}` ordered oldest first, with reference as tie-breaker |
| GET    | `/entity-review/disputes/:reference`       | One private row; absent or other-network references return 404                                                                                                        |
| POST   | `/entity-review/disputes/:reference/close` | `{outcome: "What changed, or that nothing did"}`, required nonblank plain text, same cap. Returns `{reference}`. Repeated closure returns 409                         |

A reviewer row contains `reference`, `entityId`, `network`, `subject`, escaped `text`/`email`/`account`/`outcome`, `state`, `submittedAt`, `closedAt`. Closing and its immutable private audit (reviewer, outcome, date) are one transaction. If a separate public correction is warranted, the reviewer uses its existing dedicated review route, which writes the appropriate public Record. Closing by itself never publishes the allegation or outcome.

## Dependency and verification limits

The declined-claim attachment requirement is blocked by #508, whose entity-claim storage and ownership checks are absent on the target branch. A supplied `claimId` is rejected: 401 when anonymous, 503 when signed in. No unverified attachment is stored. That flow is not implemented or claimed complete; it must be connected to the genuine declined-claim authorization once #508 lands.

Durable checks: `backend/src/entity-disputes/*.spec.ts` and `backend/test/entity-disputes.e2e-spec.ts` (real PostgreSQL, actual JWT validation and reviewer guard). Public directory and Record responses are byte-identical across submission. The profile's live `readAt` timestamp necessarily differs between reads; all other profile content is byte-identical. The directory's unrelated funds reader is fixed as a fixture; public queries and serializers are real. No live chain calls, emails, deployments, wallet operations or remote manual jobs are exercised.

Migration: `backend/src/migrations/1796422000000-EntityDisputes.ts`; `down()` removes only these private tables. Reverting drops submitted disputes and private audit: use only for intentional rollback with the appropriate data-preservation procedure, not routine operations.
