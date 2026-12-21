# og-queue

The Open Graph render queue contract (#793): queue and job names, the per-object
deduplication key and `enqueueOgRender`, the helper backend sync jobs call when an
object changes. `og-types.ts` holds the type registry's names (#803), read by the
worker, the `/og` endpoint allow-list and the frontend metadata helper.

`scripts/sync-shared-packages.mjs` copies `src/` into `backend/src/og-images/queue/`
and `queue-backend/src/og-images/queue/`; edit it here. The frontend imports
`src/og-types.ts` directly (and its Dockerfile copies it).
