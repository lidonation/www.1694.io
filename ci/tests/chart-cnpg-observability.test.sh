#!/bin/sh
# helm template tests for the CNPG observability slice of the chart (#231):
# Cluster PodMonitor, max_slot_wal_keep_size, PrometheusRule alerts and the
# INTERNAL::1694 Grafana dashboard ConfigMap. No cluster access required.
#
# Usage: sh ci/tests/chart-cnpg-observability.test.sh   (set HELM to pick helm)
set -eu
here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
chart_src="$here/../../chart"
helm=${HELM:-helm}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM
cp -R "$chart_src" "$tmp/chart"
failures=0
count=0

pass() { count=$((count + 1)); }
fail() {
  count=$((count + 1))
  failures=$((failures + 1))
  echo "FAIL $1"
}

render() {
  # $1 = preview|production; rest = extra helm args
  env=$1; shift
  # The public API has its own test, chart-public-api.test.py.
  # NB: extra helm args arrive in $@; do not `set --` before using them.
  if [ "$env" = production ]; then set -- -f "$tmp/chart/values.prod.yaml" "$@"; fi
  "$helm" template www-1694 "$tmp/chart" \
    -f "$tmp/chart/values.yaml" -f "$tmp/chart/values.contabo.yaml" \
    --set-string ipfs.clusterApiUrl=dummy,ipfs.clusterApiUser=dummy,ipfs.clusterApiPassword=dummy,ipfs.gatewayUrl=dummy \
    --set cnpg.superuserPassword=dummy --set publicApi.enabled=false \
    "$@" > "$tmp/out-$env.yaml" 2> "$tmp/err-$env.txt"
}

document() {
  # $1 = env, $2 = template file name -> prints that rendered document
  awk -v src="www-1694/templates/$2" '/^---$/{p=0} /^# Source: /{p=($3==src)} p' "$tmp/out-$1.yaml"
}

preview_ns=voltaire-preview
prod_ns=voltaire
cluster=www-1694-cnpg-cluster
# The pooler's PodMonitor is named after the Pooler, so its job label is
# <ns>/www-1694-cnpg-pooler, not <ns>/<cluster>-pooler.
pooler=www-1694-cnpg-pooler

for env in preview production; do
  if [ "$env" = production ]; then ns=$prod_ns; wal=6GB; else ns=$preview_ns; wal=15GB; fi
  render "$env"
  if [ ! -s "$tmp/out-$env.yaml" ]; then
    fail "$env: render produced no output: $(cat "$tmp/err-$env.txt")"
    continue
  fi
  pass

  # R1: Cluster PodMonitor on, job-scoped per the ticket (pooler already on).
  document "$env" cnpg.cluster.yaml > "$tmp/cluster"
  if grep -q 'enablePodMonitor: true' "$tmp/cluster"; then pass; else fail "$env: Cluster missing monitoring.enablePodMonitor: true"; fi

  # R6: per-env WAL slot cap (reload-only parameter).
  if grep -q "max_slot_wal_keep_size: \"$wal\"" "$tmp/cluster"; then pass; else fail "$env: Cluster max_slot_wal_keep_size should be $wal"; fi

  # No forbidden metric names anywhere in the new alert/dashboard sources.
  for bad in cnpg_pg_stat_database_numbackends cnpg_pg_stat_replication_replay_lag cnpg_pg_stat_replication_state cnpg_pg_backup_failed_total cnpg_pg_backup_last_successful_timestamp pgbouncer_up; do
    if grep -q "$bad" "$tmp/out-$env.yaml"; then fail "$env: forbidden metric $bad rendered"; fi
  done
  pass

  # No cluster= label filtering on CNPG series (fails silent; only job=).
  if grep -E 'cnpg_|barman_cloud_' "$tmp/out-$env.yaml" | grep -q 'cluster='; then
    fail "$env: CNPG expression filters on cluster= (matches nothing)"
  else
    pass
  fi

  # R2: barman-cloud plugin + six-field schedule retained.
  if grep -q 'barman-cloud.cloudnative-pg.io' "$tmp/cluster" && grep -q 'schedule: "0 45 3 \* \* \*"' "$tmp/cluster"; then
    pass
  else
    fail "$env: barman-cloud plugin or six-field schedule missing"
  fi

  # R3: PrometheusRule in the release namespace with all 13 ticket alerts.
  document "$env" cnpg.alerts.yaml > "$tmp/alerts"
  if grep -q 'kind: PrometheusRule' "$tmp/alerts" && grep -q "namespace: $ns" "$tmp/alerts"; then pass; else fail "$env: PrometheusRule missing or in wrong namespace"; fi
  for alert in CNPGInstanceDown CNPGNoPrimary CNPGReplicaNotStreaming CNPGReplicationLag CNPGWalArchivingStalled CNPGWalArchiveFailures CNPGBackupTooOld CNPGBackupMetricMissing CNPGVolumeFilling CNPGXidWraparound CNPGLongTransaction CNPGPoolerDown CNPGPoolerClientsQueuing; do
    if grep -q "alert: $alert" "$tmp/alerts"; then :; else fail "$env: alert $alert missing"; fi
  done
  pass
  # Every alert expression is scoped to this environment's cluster or pooler job.
  if grep -E '^\s+expr:' "$tmp/alerts" | grep -v "job=\"$ns/$cluster\"" | grep -v "job=\"$ns/$pooler\"" | grep -v 'persistentvolumeclaim' > /dev/null; then
    fail "$env: an alert expr is not scoped to job $ns/$cluster or $ns/$pooler"
  else
    pass
  fi
  # Pooler alerts use the Pooler PodMonitor's real job label.
  if grep -q "job=\"$ns/$cluster-pooler\"" "$tmp/alerts"; then fail "$env: pooler alerts use non-existent job $ns/$cluster-pooler"; else pass; fi
  if [ "$(grep -o "job=\"$ns/$pooler\"" "$tmp/alerts" | wc -l)" -eq 3 ]; then pass; else fail "$env: expected 3 pooler selectors on job $ns/$pooler"; fi
  # No primary must fire when every instance is a replica: count() over an
  # empty filter returns no sample, so the expression must not rely on it.
  if grep -A4 'alert: CNPGNoPrimary' "$tmp/alerts" | grep -q 'sum(1 - cnpg_pg_replication_in_recovery'; then pass; else fail "$env: CNPGNoPrimary cannot fire when all instances are replicas"; fi
  # Volume alert is scoped to this namespace and cluster PVCs.
  if grep -q "namespace=\"$ns\", persistentvolumeclaim=~\"$cluster-" "$tmp/alerts"; then pass; else fail "$env: volume alert not scoped to $ns/$cluster PVCs"; fi

  # Both releases would claim the same object, so only production owns the board.
  if grep -q 'namespace: cattle-dashboards' "$tmp/out-$env.yaml"; then owns=yes; else owns=no; fi
  if [ "$env" = production ]; then expected=yes; else expected=no; fi
  if [ "$owns" = "$expected" ]; then pass; else fail "$env: dashboard rendered=$owns, expected $expected"; fi
done

# R4: dashboard ConfigMap where the sidecar watches, labelled for import,
# rendered only by the release that enables it (production).
for env in production; do
  render "$env" --set cnpg.dashboard.enabled=true
  document "$env" cnpg.dashboard.yaml > "$tmp/dash-cm"
  if grep -q 'kind: ConfigMap' "$tmp/dash-cm" \
    && grep -q 'namespace: cattle-dashboards' "$tmp/dash-cm" \
    && grep -q 'grafana_dashboard: "1"' "$tmp/dash-cm"; then
    pass
  else
    fail "$env: dashboard ConfigMap must live in cattle-dashboards with grafana_dashboard=1"
  fi

  # Dashboard JSON: title, uid, Mainnet default, one visible Database select.
  python3 - "$tmp/dash-cm" "$env" "$pooler" <<'EOF' || fail "$env: dashboard JSON invalid"
import json, re, sys
doc = open(sys.argv[1]).read()
m = re.search(r'www-1694-dbs\.json: \|-\n((?:    .*\n)+)', doc)
dash = json.loads('\n'.join(l[4:] for l in m.group(1).splitlines()))
assert dash['title'] == 'INTERNAL::1694', dash['title']
assert dash['uid'] == 'www-1694-dbs', dash['uid']
names = [v['name'] for v in dash['templating']['list']]
assert 'namespace' in names and 'cluster' in names, names
nsvar = next(v for v in dash['templating']['list'] if v['name'] == 'namespace')
assert nsvar['label'] == 'Database', nsvar
assert nsvar['current']['value'] == 'voltaire', nsvar['current']
vals = [o['value'] for o in nsvar['options']]
assert 'voltaire' in vals and 'voltaire-preview' in vals, vals
pvar = next(v for v in dash['templating']['list'] if v['name'] == 'pooler')
assert pvar['query'] == sys.argv[3] and pvar['hide'] == 2, pvar
panels = [p for row in dash['panels'] for p in row.get('panels', [])]
assert len(panels) >= 40, len(panels)
exprs = []
def walk(o):
    if isinstance(o, dict):
        for k, v in o.items():
            if k == 'expr' and isinstance(v, str):
                exprs.append(v)
            else:
                walk(v)
    elif isinstance(o, list):
        for v in o:
            walk(v)
walk(dash)
assert exprs, 'dashboard has no queries'
bad = [e for e in exprs if 'cluster=' in e or '$cluster-pooler' in e]
assert not bad, bad[:1]
assert any('job="$namespace/$pooler"' in e for e in exprs), 'no pooler queries'
print(f"dashboard {sys.argv[2]}: {len(panels)} panels, {len(exprs)} queries")
EOF
  pass
done

# Without backups there is no plugin metric or archive: no backup/WAL alerts.
render preview --set cnpg.backup.enabled=false
document preview cnpg.alerts.yaml > "$tmp/alerts"
for alert in CNPGWalArchivingStalled CNPGWalArchiveFailures CNPGBackupTooOld CNPGBackupMetricMissing; do
  if grep -q "alert: $alert" "$tmp/alerts"; then fail "cnpg.backup.enabled=false still renders $alert"; fi
done
if grep -q 'alert: CNPGInstanceDown' "$tmp/alerts"; then pass; else fail "cnpg.backup.enabled=false dropped the instance alerts"; fi

# Disabled CNPG renders none of the four observability objects. Other
# components (og-images, Redis) own PrometheusRules that must stay.
render preview --set cnpg.enabled=false,cnpg.dashboard.enabled=true
if [ -n "$(document preview cnpg.alerts.yaml)" ]; then fail "cnpg.enabled=false still renders the CNPG PrometheusRule"; fi
for kind in 'alert: CNPG' 'kind: postgresql.cnpg.io' 'kind: barmancloud.cnpg.io' 'namespace: cattle-dashboards'; do
  if grep -q "$kind" "$tmp/out-preview.yaml"; then fail "cnpg.enabled=false still renders $kind"; fi
done
pass

echo "chart-cnpg-observability: $count checks, $failures failures"
exit "$([ "$failures" -eq 0 ] && echo 0 || echo 1)"
