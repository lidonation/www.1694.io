# Isolated Dingo + Adder Preview experiment (#556)

Source: [work item 556](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/556).
Target: `dev`, per CONTRIBUTING.md unless the requester overrides it.
This is not a replacement for the existing governance indexer or a production
capacity recommendation. Local deployment-contract tests cannot complete the
live experiment. Keep the MR Draft until the live acceptance evidence exists.

## Locked contract

- R1 — Standalone Helm chart under `experiments/dingo-adder-preview/chart`, not
  a dependency of the application chart or an automatic deployment. Fixed
  resource names and namespace `dingo-adder-preview-556`; reject any other
  namespace. Use that name for the Helm release too.
  Start stopped (`running: false`), one StatefulSet ordinal when enabled.
- R2 — Preview only, network magic 2, pinned Dingo 0.94.2 and Adder 0.47.0
  image indexes by digest. Native node-to-client Unix socket in one Pod;
  no Service, Ingress, host networking, hostPath, API token or application Secret.
  Adder persists its cursor; Dingo uses only its own embedded SQLite/Badger
  database. No PostgreSQL/columnar service or production credential is needed
  for the initial log-output test. Any comparison needs a separately reviewed,
  bounded isolated deployment and least-privilege credentials.
- R3 — Default-deny ingress/egress; allow only explicit public IPv4 Preview
  relay addresses on TCP 3001. The same addresses populate topology. No broad
  Internet, private-cluster, DNS, HTTP or database egress. Relay addresses and a
  CSI storage class must be supplied; no usable live deployment defaults.
  Restricted Pod security; no service-account token or RBAC grants.
- R4 — At most one Pod writes node data and cursor volumes, enforced by
  ReadWriteOncePod PVCs (requires supporting CSI driver/Kubernetes). Never
  substitute ReadWriteOnce or force-delete a Pod to make a test pass.
  Proposed, not measured: node request 2 CPU/4Gi, limit 4 CPU/8Gi;
  Adder request 100m/256Mi, limit 500m/512Mi; node PVC 60Gi, cursor PVC 1Gi.
  Namespace quotas bound pods, CPU, memory, ephemeral storage and PVC storage.
- R5 — Separate node startup/liveness from readiness; readiness can remain false
  during sync without causing restart loops. Persist cursor and node database
  across ordinary graceful restarts. Stop preserves volumes; teardown explicitly
  names only this experiment and requires evidence export before PVC deletion.
- R6 — Record actual node tip/start slot, independent Preview tip/hash source,
  startup duration, CPU/memory/disk and lag samples, real block/governance/
  rollback events, restart recovery/volume reuse and denied production access.
  Missing observations remain `not-run`/`not-observed`, never synthetic success.
- R7 — Use genesis ChainSync without snapshot/Mithril bootstrap initially.
  Probe historical block intersection/replay explicitly. If a later run uses a
  snapshot, record its identity and earliest replayable point independently;
  do not infer history from snapshot success. Do not claim Preview measurements
  establish mainnet capacity or minimum viable cluster capacity.

## Test cases and acceptance

Offline Helm regression: R1–R5 and R7 configuration, negative namespace, fixed resource identity across Helm release names,
unknown values, unsafe relay addresses, mutable/unapproved images, resource
inflation, missing storage class, and replica overrides. Retain the tests in the
existing offline CI job. Test rendered objects rather than string snapshots.
Verify pinned CLI flags against upstream release binaries. No application
runtime modules, schemas, API contracts or UI change.

R6, actual R4/R5 behavior, historical replay and minimum cluster capacity require
an authorized live cluster and cannot pass through mocked/static tests. The
operator runbook defines the evidence and stop conditions. Natural rollback
absence is an outstanding acceptance item, not permission to manipulate shared
relays. Deployment authorization, writable scoped credentials, CSI support,
resource availability, retention and run duration must be confirmed before run.

## Guidance consulted

Root AGENTS.md/CLAUDE.md, README.md, CONTRIBUTING.md, .gitlab-ci.yml,
chart/values.yaml and deployment.governance-indexer.yaml, docs/cardano-api.md,
GOVERNANCE_INDEXER_DEPLOYMENT.md, docs/roadmap.md and existing ci/tests contracts.
The legacy deployment document describes shared application DB/mainnet settings;
those are not applicable to this isolated Preview test. No linked issues or
non-system ticket comments were present when read.

The referenced .claude/docs/project-constitution.md and spec template are absent
in the fresh dev checkout and inspected existing project checkout. The existing
checkout has GitNexus skills but no .claude/docs; current tracked specs live in
docs/specs. This ticket-derived spec follows that established location. No other
project-specific parent/sibling guidance was found in the bounded discovery.
