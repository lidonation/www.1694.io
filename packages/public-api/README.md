# public-api

What the public API at `/v1` and the page about it must agree on (#902):

- `limits.ts`: how many requests one client may send, and in what time.

`scripts/sync-shared-packages.mjs` copies `src/` into the backend at `src/public-api/shared/`;
edit it here. The frontend imports the package directly.
