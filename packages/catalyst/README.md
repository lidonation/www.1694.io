# catalyst

What the API in `backend` and the `catalyst-proposals` job in `queue-backend` must agree on (#914):

- `catalyst-groups.ts`: which Catalyst Explorer groups and proposals belong to each entity.
- `upstream.ts`: the proposal rows Catalyst Explorer gives, which are saved as they are.

`scripts/sync-shared-packages.mjs` copies `src/` into each app at `src/catalyst/shared/`;
edit it here. `backend/src/entity-registry/catalyst-groups.ts` re-exports the first file.
