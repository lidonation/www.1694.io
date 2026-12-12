#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
render() {
  helm template archive chart \
    --set ipfs.clusterApiUrl=http://ipfs:9094,ipfs.clusterApiUser=fixture,ipfs.clusterApiPassword=fixture,ipfs.gatewayUrl=http://ipfs:8080 \
    "$@"
}
render > "$scratch/default"
grep -A1 'name: GOVTOOL_BUDGET_ARCHIVE_ENABLED' "$scratch/default" | grep -q 'value: "false"'
render -f chart/values.prod.yaml > "$scratch/production"
grep -A1 'name: GOVTOOL_BUDGET_ARCHIVE_ENABLED' "$scratch/production" | grep -q 'value: "false"'
render --set backend.govtoolBudgetArchiveEnabled=true > "$scratch/enabled"
grep -A1 'name: GOVTOOL_BUDGET_ARCHIVE_ENABLED' "$scratch/enabled" | grep -q 'value: "true"'
[ "$(awk '/^# Source: /{source=$3} /name: GOVTOOL_BUDGET_ARCHIVE_ENABLED/{print source}' "$scratch/enabled")" = 'www-1694/templates/deployment.backend.yaml' ]
if render --set-string backend.govtoolBudgetArchiveEnabled=true > "$scratch/invalid" 2>&1; then
  echo 'Archive opt-in must reject strings instead of silently accepting them' >&2
  exit 1
fi
grep -q 'govtoolBudgetArchiveEnabled' "$scratch/invalid"
job() {
  awk -v name="$1:" '/^[^ #][^:]*:/{inside=($0 == name)} inside' .gitlab-ci.yml
}
job app-preview > "$scratch/preview-job"
job production > "$scratch/production-job"
[ -s "$scratch/preview-job" ] && [ -s "$scratch/production-job" ]
grep -q -- '--set backend.govtoolBudgetArchiveEnabled=true' "$scratch/preview-job"
if grep -q 'govtoolBudgetArchiveEnabled=true' "$scratch/production-job"; then
  echo 'Production must not opt in to the archive' >&2
  exit 1
fi
echo 'GovTool archive chart checks passed'
