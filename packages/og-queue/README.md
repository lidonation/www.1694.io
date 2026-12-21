# og-queue

The Open Graph render queue contract (#793): queue and job names, the per-object
deduplication key and `enqueueOgRender`, the helper backend sync jobs call when an
object changes. `scripts/sync-shared-packages.mjs` copies `src/` into
`backend/src/og-images/queue/` and `queue-backend/src/og-images/queue/`; edit it here.
