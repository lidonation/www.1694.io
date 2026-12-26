# upkeep

What the API in `backend` and the refresh and clean-up jobs in `queue-backend` must
agree on (#814):

- `constitution/`: how an anchor is read from a `new_constitution` action.
- `handles/`: the ADA Handle client, its shared request limit, and where the DRep
  handle snapshot is kept. The queue writes the snapshot; the API looks handles up.
- `mcp/`: the counts of calls to the MCP tools. The API adds them up in Redis; the queue pods
  publish them as metrics.
- `treasury/`: the cache keys, the chain epoch and one epoch's treasury pots. The queue fills
  the cache ahead of time; the API reads the gateway when the cache is empty.
- `uploads/`: private file storage, which files may be deleted, and how images are
  tied to a published budget comment.

`scripts/sync-shared-packages.mjs` copies `src/` into each app at `src/upkeep/shared/`;
edit it here. Backend files that lived elsewhere before re-export their part.
