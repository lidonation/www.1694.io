# App settings inventory

[The manifest](app-settings-inventory.json) is the disposition register for the Payload milestone. `live` means **candidate**, not currently runtime-editable. It requires a migration issue and an acceptance check, or a signed-off exception with reviewer, approval reference and reason. Owners are feature or operating roles, not Payload permissions. The runtime allowlist is [`runtime-settings.contract.ts`](../../packages/runtime-config/src/runtime-settings.contract.ts) ([runtime settings](runtime-config.md)). It is reviewed separately, must not expose this inventory verbatim, and must not turn approval prerequisites into editable settings. Its tests require it to match the `live` candidates here exactly.

## Source and deployment evidence

On 2026-12-17, `dev` (`8f17aac8152b9353cfdf9b547949c8b67c98cfee`) and the latest successful GitLab production deployment (`2f20a35f70fa06ab8c58652ddd4cd4b878659244`) had the same environment key and reader-path set in the scanner. The following cross-check uses explicit deployment env and the analytics ConfigMap, not pod process environments, Secret objects, or GitLab file variables. The inspected Preview and Mainnet workload images were both tagged `2.13.3-43692`.

| Explicit bool input | Preview | Mainnet |
| --- | --- | --- |
| `TREASURY_DREP_TURNOUT_ENABLED` | true | true |
| `DELEGATION_STAKE_ENABLED` | true | false |
| `PREVIEW_DELEGATION_STAKE_ENABLED` | false | false |
| `DELEGATION_COUNT_ENABLED` | true | true |
| `DELEGATION_SIZES_ENABLED` | true | true |
| `DELEGATION_MOVEMENTS_ENABLED` | true | true |
| `ACTION_SENTIMENT_READ_ENABLED` | true | false |
| `GATEWAY_ACTION_TURNOUT` | true | true |
| `GOVTOOL_BUDGET_ARCHIVE_ENABLED` | true | false |
| `VOTING_CENTER_SURVEY_PUBLISH_ENABLED` | true | false |
| `ADDER_NOTIFICATIONS_ENABLED` | true | true |

`frontend/scripts/entrypoint.sh` substitutes `NEXT_PUBLIC_*` in built artifacts at container start. A set-but-empty key or an unresolved placeholder prevents startup. Source fallbacks describe the reader given an absent input, not a way to bypass this check. Helm injects the analytics ConfigMap into the frontend and backend. The backend Helm env also maps environment-scoped CI inputs to effective app keys. For example, the Preview delegation stake alias is a fallback at the consumer, while Preview CI folds the alias into the primary value before Helm renders it.

**Ops verification still required:** settings supplied via Secret-backed `envFrom` (including frontend placeholder inputs and local-only examples) were not inspected individually. A reference does not prove which keys are loaded or whether they are empty. Before seeding the runtime baseline, have Ops confirm presence/empty/unset for the manifest keys backed by deployment env files, in both environments. Separately approve the non-secret effective baseline. Do not fetch or share raw Secrets, CI variables or an environment dump. Do not remove retired inputs or compatibility filters until confirmed unused.

## Keeping it current

Run `python3 -B ci/check-app-settings-inventory.py` and `python3 -B ci/tests/app-settings-inventory.test.py`. CI requires both. Add `--list` to the checker to see discovered names and source paths only. Add new settings and aliases to the same logical control when they represent one decision, or classify a credential/bootstrap key as excluded. Do not commit effective credentials, deployment env files or process values.

The check is static: it covers literal app env reads, known config helpers, env examples, relevant shell/CI inputs and Helm env names. It does not evaluate arbitrary computed key names, inspect packaged assets or query deployments. For dynamic helpers, add a discovery pattern and a fixture; for Helm-only modes without an env key, record the template consumer in the manifest. Review grouping, default semantics and migration coverage in code review; CI checks structure, recorded readers and that every registered env name is still read, not whether an approval is legitimate. Remove a key from the manifest in the change that removes its last reader.
