# runtime-config

Live settings from the private CMS (#727), for `backend` and `queue-backend`: the
settings contract, the PostgreSQL store and `RuntimeConfigService`. How settings
behave, and how to switch them on, is in
[`docs/implementation/runtime-config.md`](../../docs/implementation/runtime-config.md).

`scripts/sync-shared-packages.mjs` copies `src/` into each app at
`src/runtime-config/shared/`; edit it here. The frontend imports
`src/runtime-settings.contract.ts` directly (and its Dockerfile copies it), and
`cms/src/runtime-settings.contract.ts` is a checked copy.
