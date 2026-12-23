# governance-core

Chain reads, survey reads and the notice writer that both `backend` and
`queue-backend` run (#811): the API serves them on request, the queue's notice
jobs run them on a schedule.

`scripts/sync-shared-packages.mjs` copies `src/` into each app at
`src/governance-core/`; edit it here. The folders keep the names they had in
`backend/src`, where a one-line re-export stays for each file the API still
imports from its old path.

Files here may import only each other and what both apps provide:

- `../../blockfrost/blockfrost.service`: each app's own gateway client, with its
  own request budget. Both wrap `src/blockfrost/gateway-client.ts`.
- `../../action-surveys/shared/*`: survey, metadata and gateway envelope rules (#809). Import them
  from there; never copy them here.
- `../../common/http/shared/*` and `../../runtime-config/shared/*`: the other
  shared packages.
- `../../notifications/shared/*`: chat channels, links, wording and the send clients (#810).

In a spec, mock the copy (`../governance-core/...`), not the re-export: shared
files import each other directly.
