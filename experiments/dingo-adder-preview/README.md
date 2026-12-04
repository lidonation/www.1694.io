# Dingo + Adder Preview experiment

**Status: NOT DEPLOYED.** The offline deployment contract is implemented, not the
live acceptance experiment. [Specification](../../docs/specs/556-dingo-adder-preview.md).
No production/application resource, credential, table or deployment is changed.
This chart is deliberately outside `chart/` and is not installed by application CI.

## Versions and upstream behavior

Checked 2026-12-04 against release binaries and public OCI indexes:

| Component | Release | Immutable image index |
| --- | --- | --- |
| Dingo | [v0.94.2](https://github.com/blinklabs-io/dingo/releases/tag/v0.94.2), commit ea9a4b2 | `ghcr.io/blinklabs-io/dingo:0.94.2@sha256:7ee212e0ca1c504645fc9ae16688b99b335cbc25a06fb9cad00c4e2848778412` |
| Adder | [v0.47.0](https://github.com/blinklabs-io/adder/releases/tag/v0.47.0), commit 3e43658 | `ghcr.io/blinklabs-io/adder:0.47.0@sha256:34a77db6dc605bac42e22a8181a138651270543440a9e640c458142c5b0d0d32` |

The [Blink Labs Preview guide](https://docs.blinklabs.io/guides/adder/009-dingo-preview-n2c/)
uses a local Unix socket. Its tip-start example does **not** prove historical
replay; a saved cursor takes precedence over an initial intersection option.
Here first start requests genesis, subsequent starts use the persisted cursor.
Dingo uses core SQLite/Badger on its own PVC, not external PostgreSQL. Adder logs
all event types in JSON with INFO threshold so blocks, governance and rollback
messages are not accidentally filtered away. The Adder config explicitly sets
Preview era parameters; changing the network name alone does not set those.

Dingo readiness is `/readyz`; startup/liveness use `/healthz`, not readiness.
Its metrics and Adder API bind to loopback. Node NtC is Unix-only. No Service or
Ingress exists, and the namespace quota admits none (including LoadBalancer and
NodePort Services). StatefulSet `serviceName` is an identity only; no consumer relies
on a governing Service's DNS here. Socket parent is private to UID 1000, avoiding
Dingo's rejection of a group/world-writable socket directory. Both binaries run
without privileges, application Secrets or a Kubernetes API token.

## Resource proposal, not measured capacity

| Resource | Request | Limit / allocation |
| --- | --- | --- |
| Dingo | 2 CPU, 4Gi memory, 1Gi ephemeral | 4 CPU, 8Gi memory, 2Gi ephemeral |
| Adder | 100m CPU, 256Mi memory, 1Gi ephemeral | 500m CPU, 512Mi memory, 2Gi ephemeral |
| Init container (not concurrent) | 100m CPU, 128Mi, 128Mi ephemeral | 500m CPU, 512Mi, 256Mi ephemeral |
| Node / cursor PVCs | 60Gi / 1Gi | 61Gi total quota |
| Namespace | 1 Pod, 2 PVCs | 4.5 CPU / 8.5Gi memory container limits; 4Gi ephemeral |

Scheduler requests total 2.1 CPU, 4.25Gi memory and 2Gi ephemeral storage **plus**
Pod/runtime and storage-system overhead. These are proposed limits, not the
minimum that successfully syncs or available capacity in the target cluster.
Use a CSI driver supporting `ReadWriteOncePod` (Kubernetes 1.29+ and appropriate
CSI sidecar versions). Do not downgrade to RWO: RWO permits two Pods on one node.
One StatefulSet ordinal, OnDelete updates, a one-Pod quota and RWOP claims bound
writers. No force deletion or manual second mount is allowed for this test.

Initial bootstrap is genesis, not a snapshot. Mithril and peer sharing are off.
Only approved, independently verified public IPv4 Preview relays on TCP 3001
are allowed. There is no DNS, HTTP, database or private-cluster egress. This
necessarily denies any optional metadata fetching and unlisted discovered peer.
Re-resolve the Preview relay before each run; stale IPs can stop synchronization.
No external database is provisioned. Any PostgreSQL/columnar comparison needs a
separate scoped budget, schema/database, least-privilege role and teardown plan.

## Operator gates

These commands are for an authorized human, not a record of commands already run.
No CI deployment job installs this experiment. Do **not** run application
`app-preview` or `production` jobs for it.

Before provisioning, record the approved cluster/context, namespace owner,
start/stop UTC deadline (proposed first window: at most six hours), retention and
cost budget. Check allocatable/requested resources, actual free disk, CSI RWOP
support, kubelet log rotation/retention, NetworkPolicy enforcement and restricted
Pod security. Confirm registry pulls work. If any gate is unknown, stop.
Use credentials scoped to this namespace for writes; no application database key
or node signing key is necessary. A cluster operator provisions the namespace.

```sh
export CONTEXT='the-explicitly-approved-context'
export NS='dingo-adder-preview-556'
export RELEASE='dingo-adder-preview-556'
export CHART='experiments/dingo-adder-preview/chart'
# Keep this small values file outside the repository. No secrets belong in it.
export VALUES='/secure/path/approved-preview-values.yaml'
# It must contain storageClass and relayAddresses, not application values.
# Resolve preview-node.play.dev.cardano.org, verify its current Preview network,
# and record the selected public IPv4s, port 3001, source and UTC time in evidence.
kubectl --context "$CONTEXT" get nodes
kubectl --context "$CONTEXT" get storageclasses
kubectl --context "$CONTEXT" describe nodes
helm template "$RELEASE" "$CHART" --namespace "$NS" -f "$VALUES" > /tmp/556-stopped.yaml
# Review the entire render: magic 2, pinned digests, replicas 0, RWOP, allowlist,
# exact namespace, quotas, non-root security, no Services or Secrets/DB endpoints.
```

An operator must confirm the namespace does not already exist. Never adopt an
existing namespace or Helm release owned by someone else. The namespace bootstrap
is the only cluster-scoped write. Install **stopped first**, inspect isolation,
then explicitly start. Do not combine creation and running=true in one install:
a Pod must not race the initial NetworkPolicy installation.

```sh
kubectl --context "$CONTEXT" create -f experiments/dingo-adder-preview/namespace.yaml
helm --kube-context "$CONTEXT" install "$RELEASE" "$CHART" --namespace "$NS" -f "$VALUES" --set running=false
kubectl --context "$CONTEXT" --namespace "$NS" get networkpolicy,resourcequota,statefulset
kubectl --context "$CONTEXT" --namespace "$NS" describe networkpolicy
# Verify your CNI enforces ingress AND egress policy before enabling the Pod.
helm --kube-context "$CONTEXT" upgrade "$RELEASE" "$CHART" --namespace "$NS" -f "$VALUES" --set running=true --history-max 5
kubectl --context "$CONTEXT" --namespace "$NS" get pods,pvc -w
```

Start log capture as soon as the Pod is initialized. Genesis replay emits an
Adder event per block, and kubelet rotation (commonly 10Mi x 5 per container)
discards anything not streamed out, including governance and rollback events
needed as evidence. Each loop restarts after a container restart; lines can
repeat after a dropped stream, so deduplicate by timestamp when analysing.

```sh
export POD='dingo-adder-preview-556-0'
# Outside the repository; approved internal storage only.
export EVIDENCE='/secure/path/556-evidence'
kubectl --context "$CONTEXT" --namespace "$NS" wait --for=condition=Initialized "pod/$POD" --timeout=15m
for c in dingo adder; do
  (while :; do
    kubectl --context "$CONTEXT" --namespace "$NS" logs -f --timestamps "$POD" -c "$c" >> "$EVIDENCE/$c.log"
    sleep 5
  done) &
done
# Stop both loops (kill %1 %2) only after the final evidence export.
```

Do not wait for readiness as a proxy for successful bootstrap. Follow node logs
and increasing chain slots. Adder can initially restart while the socket is
absent; record that separately from failed node health. Stop at deadline or on
OOM, repeated liveness restarts, exhausted space, stalled tip, unexpected network
traffic, missing policy enforcement or an attempted write outside the namespace.
If the initial six-hour window cannot reach tip, report the observed progress and
blocker, not a successful event-stream experiment. Never silently raise budgets.

## Evidence and acceptance

Keep raw logs/observations outside the repository, with UTC timestamps, exact
reviewed commit, rendered-config SHA-256, context identity, image IDs and command
exit status. Store evidence through approved internal Files, not public URLs.
The following are **not observed yet**. Check each only after the actual test:

- [ ] Network: Dingo/Adder Preview magic 2; independent source explicitly Preview.
- [ ] Startup: start UTC, first healthy time, first block/start slot/hash, first
  ready time, tip slot/hash and startup durations. Retain `/healthz` and `/readyz`
  response bodies; their node-local tip gap is not an independent freshness check.
- [ ] Independently compare a recent slot **and block hash** using a Preview
  explorer or separately administered Preview node/API. Record source URL/network,
  observation UTC and response, and calculate lag from contemporaneous slots.
  A shared upstream or wall-clock readiness alone is not independence.
- [ ] Actual `input.block`, `input.governance` and `input.rollback` log events.
  Preserve event payload, transaction/block hash, slot and observed UTC. Cross-check
  the governance transaction and action/certificate against an independent Preview
  source. Select a known, real Preview governance transaction; do not manufacture
  or submit a transaction for acceptance. If none appears during the window,
  record not observed, and only attempt historical replay after proving availability.
- [ ] Natural rollback payload and subsequent block continuity. If none occurs,
  mark not observed. Do not perturb shared relays to force one. Synthetic unit
  fixtures would test a consumer, not prove this node emitted a real rollback.
- [ ] CPU and memory samples during bootstrap and at tip, with sample intervals,
  maxima and duration; PVC size/actual used bytes, node disk trend, OOM/restart
  counts and sync lag. Include node/pod overhead and concurrent workloads. Take
  CPU/memory time series from the cluster's existing Prometheus cAdvisor series
  (`container_cpu_usage_seconds_total`, `container_memory_working_set_bytes`,
  `namespace="dingo-adder-preview-556"`); `kubectl top` is only a point sample.
  Dingo's own metrics stay on loopback and are read with the exec example below.
  If metrics-server/Prometheus is unavailable, state that rather than invent values.
- [ ] Single writer: StatefulSet replicas 1, claim access mode RWOP, Pod/PVC/PV
  UIDs and CSI support. A controlled competing **non-writing** Pod mount must be
  rejected by RWOP. Use the same reviewed resource/security limits; remove it
  immediately. The one-Pod quota may reject it first; that alone does not prove
  CSI RWOP enforcement. Operator-managed CSI validation outside this namespace
  is a prerequisite if quota prevents a direct test. Never relax the quota or
  mount the real database in a second writer to demonstrate it.
- [ ] Access-deny: use the node container's existing diagnostic tools to probe a
  known controlled canary outside the allowlist. Record rejection and CNI flow
  evidence. Verify an outside namespace cannot reach Pod listeners. Do not try
  application DB credentials/queries or send transactions. No production table
  access is necessary. Policy rendering alone does not prove runtime isolation.
- [ ] Restart: record Pod, node/cursor PVC and PV UIDs and last emitted slot/hash;
  gracefully delete only this Pod, wait for recreation, confirm the same volumes,
  saved-cursor intersection and subsequent blocks. Also restart Adder alone by
  terminating its process through an authorized runtime mechanism if available;
  no shell in its minimal image is assumed. Record duplicates/gaps and the exact
  last persisted vs last delivered point; log output is not exactly-once delivery.
- [ ] Historical availability: using a separate, bounded read-only ChainSync
  diagnostic client, request a known older point and fetch its block. Record
  requested and returned slot/hash, earliest tested available point and failures.
  Do not point a second Adder writer at the live cursor DB. If using a later
  snapshot/bootstrap method, record artifact identity and repeat this probe;
  a snapshot/ledger state does not establish replayable block history.
- [ ] Stop/recovery/cleanup evidence and any retained storage cost. A successful
  Preview run still does not establish minimum cluster or mainnet capacity.

Read-only observation examples (no whole-Secret/environment dumps):

```sh
kubectl --context "$CONTEXT" --namespace "$NS" get pod "$POD" -o wide
kubectl --context "$CONTEXT" --namespace "$NS" logs "$POD" -c dingo --timestamps
kubectl --context "$CONTEXT" --namespace "$NS" logs "$POD" -c adder --timestamps
kubectl --context "$CONTEXT" --namespace "$NS" top pod "$POD" --containers
kubectl --context "$CONTEXT" --namespace "$NS" get pvc
kubectl --context "$CONTEXT" --namespace "$NS" exec "$POD" -c dingo -- wget -qO- http://127.0.0.1:12799/healthz
kubectl --context "$CONTEXT" --namespace "$NS" exec "$POD" -c dingo -- wget -qO- http://127.0.0.1:12799/readyz
kubectl --context "$CONTEXT" --namespace "$NS" exec "$POD" -c dingo -- wget -qO- http://127.0.0.1:12798/metrics
kubectl --context "$CONTEXT" --namespace "$NS" exec "$POD" -c dingo -- df -h /data/db
kubectl --context "$CONTEXT" --namespace "$NS" exec "$POD" -c dingo -- du -sk /data/db
# Graceful whole-Pod restart, only after evidence export and authorization:
kubectl --context "$CONTEXT" --namespace "$NS" delete pod "$POD" --wait=true
```

## Stop and cleanup

Stop retains PVCs and cursor. Export logs before the Pod is removed. OnDelete
means config/image changes do not replace a running Pod automatically; stop then
start deliberately to apply a reviewed change. Do not use force deletion.

```sh
helm --kube-context "$CONTEXT" upgrade "$RELEASE" "$CHART" --namespace "$NS" -f "$VALUES" --set running=false --history-max 5
kubectl --context "$CONTEXT" --namespace "$NS" get pods,pvc
# Recovery, only inside the approved budget and deadline:
helm --kube-context "$CONTEXT" upgrade "$RELEASE" "$CHART" --namespace "$NS" -f "$VALUES" --set running=true --history-max 5
```

**Irreversible cleanup:** export evidence, stop again, verify no Pod is running,
and obtain the storage owner's approval to discard this experiment's data.
Uninstall retains StatefulSet PVCs by design. Inspect the bound PV reclaim policy;
Retain can leave a backing disk needing storage-operator cleanup even after PVC
removal. Never delete shared volumes or use wildcard/cluster-wide cleanup.

```sh
helm --kube-context "$CONTEXT" uninstall "$RELEASE" --namespace "$NS"
kubectl --context "$CONTEXT" --namespace "$NS" get pods,pvc
kubectl --context "$CONTEXT" --namespace "$NS" delete pvc node-data-dingo-adder-preview-556-0 cursor-dingo-adder-preview-556-0
# Only after checking the namespace contains nothing unrelated:
kubectl --context "$CONTEXT" delete namespace "$NS"
# Storage operator verifies the two recorded PVs/backing volumes were reclaimed.
```

## Local verification

```sh
python3 ci/tests/dingo-adder-preview.test.py
```

The test uses Helm and PyYAML only and does not access a cluster. Its public IPs
are configuration fixtures, **not approved Preview relays**. Live checks above
are still required. No test result here is a node sync, governance observation,
rollback, restart, disk measurement, historical replay or teardown result.
