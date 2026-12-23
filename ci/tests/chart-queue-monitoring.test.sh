#!/bin/sh
# helm template tests for the queue monitoring (#802, #807): the queue PodMonitor
# and the failed, lag, overdue and missing-metrics alerts for every queue.
# No cluster access required.
#
# Usage: sh ci/tests/chart-queue-monitoring.test.sh   (set HELM to pick helm)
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
  if [ "$env" = production ]; then set -- -f "$tmp/chart/values.prod.yaml" "$@"; fi
  "$helm" template www-1694 "$tmp/chart" \
    -f "$tmp/chart/values.yaml" -f "$tmp/chart/values.contabo.yaml" \
    --set-string ipfs.clusterApiUrl=dummy,ipfs.clusterApiUser=dummy,ipfs.clusterApiPassword=dummy,ipfs.gatewayUrl=dummy \
    --set cnpg.superuserPassword=dummy \
    "$@" > "$tmp/out-$env.yaml" 2> "$tmp/err-$env.txt"
}

document() {
  awk -v src="www-1694/templates/$2" '/^---$/{p=0} /^# Source: /{p=($3==src)} p' "$tmp/out-$1.yaml"
}

for env in preview production; do
  if [ "$env" = production ]; then ns=voltaire; else ns=voltaire-preview; fi
  if ! render "$env"; then
    fail "$env: render failed: $(cat "$tmp/err-$env.txt")"
    continue
  fi
  document "$env" queue.monitoring.yaml > "$tmp/mon"

  # The PodMonitor scrapes /metrics on the queue pods' named port.
  if grep -q 'kind: PodMonitor' "$tmp/mon" \
    && grep -q "namespace: $ns" "$tmp/mon" \
    && grep -q 'service: "queue"' "$tmp/mon" \
    && grep -q 'port: queue' "$tmp/mon" \
    && grep -q 'path: /metrics' "$tmp/mon"; then pass; else fail "$env: queue PodMonitor missing or mis-targeted"; fi

  if grep -q 'kind: PrometheusRule' "$tmp/mon"; then pass; else fail "$env: queue PrometheusRule missing"; fi
  for alert in Www1694QueueJobsFailed Www1694QueueLag Www1694RecurringJobOverdue Www1694QueueMetricsMissing; do
    if grep -q "alert: $alert" "$tmp/mon"; then pass; else fail "$env: alert $alert missing"; fi
  done

  # Every expression is scoped to this release's namespace.
  if grep -E '^\s+expr:' "$tmp/mon" | grep -v "namespace=\"$ns\"" > /dev/null; then
    fail "$env: a queue alert is not scoped to namespace $ns"
  else pass; fi

  # Every replica reports the same queue-wide figures: aggregate with max, never sum.
  if grep -E '^\s+expr:' "$tmp/mon" | grep -q 'sum('; then
    fail "$env: queue alerts sum replicas that report the same figures"
  else pass; fi
  # $1 = alert, $2 = text its expression must hold
  expects() {
    if grep -A6 "alert: $1$" "$tmp/mon" | grep 'expr:' | grep -qF "$2"; then pass; else fail "$env: $1 must use $2"; fi
  }
  # Each alert names the queue it is about, so none is tied to one queue.
  expects Www1694QueueJobsFailed 'max by (queue) (increase(queue_failed_total{'
  expects Www1694QueueLag 'max by (queue) (queue_lag_seconds{'
  expects Www1694RecurringJobOverdue 'time() - max by (queue, schedule) (recurring_job_last_success_timestamp_seconds{'
  expects Www1694RecurringJobOverdue '2 * max by (queue, schedule) (recurring_job_longest_gap_seconds{'
  expects Www1694QueueMetricsMissing 'absent(queue_lag_seconds{'
done

render preview --set queue.monitoring.enabled=false
if grep -q 'Www1694Queue' "$tmp/out-preview.yaml"; then fail "queue.monitoring.enabled=false still renders the queue alerts"; else pass; fi

# Images in every site language are drawn for Mainnet only.
render preview
render production
for pair in preview:false production:true; do
  env=${pair%%:*}; want=${pair##*:}
  got=$(sed -n '/name: OG_TRANSLATIONS_ENABLED$/{n;s/.*value: "\(.*\)"$/\1/p;}' "$tmp/out-$env.yaml")
  if [ "$got" = "$want" ]; then pass; else fail "$env: OG_TRANSLATIONS_ENABLED is '$got', want '$want'"; fi
done

# Deleting replaced images stays off until it is turned on on purpose.
for env in preview production; do
  got=$(sed -n '/name: OG_CLEANUP_DELETES_ENABLED$/{n;s/.*value: "\(.*\)"$/\1/p;}' "$tmp/out-$env.yaml")
  if [ "$got" = "false" ]; then pass; else fail "$env: OG_CLEANUP_DELETES_ENABLED is '$got', want 'false'"; fi
done

echo "chart-queue-monitoring: $count checks, $failures failures"
exit "$([ "$failures" -eq 0 ] && echo 0 || echo 1)"
