# action-surveys

What `backend` and `queue-backend` must agree on to publish and read action surveys
(#809): survey definitions and their document hashes, which survey serves an action,
the platform wallet and the inputs it has reserved, and the gateway and IPFS calls
behind them. The queue publishes; the backend reads, sponsors fees and builds votes
from the same rules, so a survey is never published twice.

`scripts/sync-shared-packages.mjs` copies `src/` into each app at
`src/action-surveys/shared/`; edit it here. Backend files that lived elsewhere before
re-export their part. The frontend imports `src/cip179-answers.contract.ts` and
`src/transaction-attribution.contract.ts` directly (and its Dockerfile copies them),
so those two must stay free of imports.
