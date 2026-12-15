# Translation volunteer rollout

The anonymous signup stores a Weblate username and a site target locale in the private `translation_volunteer_requests` queue. It does not check whether a name is taken, contact the applicant, or use Weblate's write API. Treat applications as unverified. A repeat of the same username (ignoring ASCII case) and language receives the same receipt and does not reopen a reviewed request. Nothing from this queue is read by the metrics endpoint.

## Staff the private queue before enabling intake

1. Apply the backend migration. Assign the translation team a queue owner and review cadence. Keep the queue on the internal database connection; grant a deployment-owned group role only schema usage, `SELECT` on `translation_volunteer_requests` and `UPDATE (reviewed_at)` on that table. Do not share the application role, grant public access, or export names to public GitLab issues, analytics, or logs.
2. Verify backend `JWT_SECRET` and `ENTITY_DISPUTE_TRUSTED_PROXIES`. The latter must contain only deployment-owned forwarding hops; with no configured hops, the service uses the socket peer. Set `TRANSLATION_VOLUNTEERS_ENABLED=true` only once the team has confirmed access. Enable and staff each database separately, or keep Preview disabled outside smoke tests.
3. Review pending requests through the private connection. Confirm the applicant controls the account before following the [existing Weblate reviewer process](../translating.md). A signup is not approval. Once triaged, stamp `reviewed_at`; restrict retention and removal to the queue owner and follow the team's private-data retention policy.

```sql
SELECT id, username, locale, submitted_at
FROM translation_volunteer_requests
WHERE reviewed_at IS NULL
ORDER BY submitted_at, id
LIMIT 100;

-- Run through the internal client with the selected id bound as a parameter.
UPDATE translation_volunteer_requests
SET reviewed_at = now()
WHERE id = $1 AND reviewed_at IS NULL;
```

## Verify reviewer coverage independently

Set `WEBLATE_METRICS_READ_TOKEN` on the **backend only**, using a dedicated Weblate account with read access to complete project, groups, roles and user membership responses (including activity flags). Verify visibility with the configured account before enabling rollout; if the deployed Weblate cannot provide this access without granting write permissions, keep metrics unavailable and do not substitute the reviewer-sync token. The credential is sent only to the fixed Weblate API origin, and the adapter uses GET only. Do not log request/response bodies at the reverse proxy or error tracker for these routes.

The counts represent active, non-superuser members of the five explicit language reviewer groups for project `1694-io`, provided Weblate grants those groups `unit.review`. Pending and revoked approvals do not count. The adapter verifies the group scopes and complete pagination; on failure it serves the last complete aggregate with its timestamp for up to an hour, then reports unavailable. It never uses pending applications or a missing value as a confirmed zero. A refresh is cached for five minutes on success; a failed refresh backs off for 30 seconds. Only the aggregate leaves the backend.

The [reviewer register and sync script](../../frontend/scripts/weblate/reviewers.mjs) still enforce one assigned reviewer per language and one assigned language per reviewer. Do not use signup or the aggregate's ability to count multilingual coverage as approval for larger teams. Changing the guard and reviewer provisioning policy requires a separate decision and change.

In Preview, verify that an anonymous repeat receives the same receipt and creates only one pending row, that the team alone can see it, and that Weblate rights do not change. Check the five public counts against the explicit Weblate groups without copying names into the smoke-test record. If the volunteer service must be disabled, turn off intake first; disabling intake leaves pending requests intact. Reverting the migration refuses to discard existing requests.
