#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
render() {
  helm template sentiment chart --show-only templates/deployment.backend.yaml \
    --set ipfs.clusterApiUrl=http://ipfs:9094,ipfs.clusterApiUser=fixture,ipfs.clusterApiPassword=fixture,ipfs.gatewayUrl=http://ipfs:8080 \
    "$@"
}
assert_flag() {
  expected=$1
  shift
  manifest=$(render "$@")
  printf '%s\n' "$manifest" | grep -A1 'name: ACTION_SENTIMENT_READ_ENABLED' | grep -q "value: \"$expected\""
}
assert_flag false
assert_flag false -f chart/values.prod.yaml -f chart/values.contabo.yaml
assert_flag true -f chart/values.contabo.yaml --set backend.actionSentimentReadEnabled=true
if render --set-string backend.actionSentimentReadEnabled=true >/dev/null 2>&1; then
  echo 'actionSentimentReadEnabled must reject strings' >&2
  exit 1
fi
job() {
  awk -v name="$1:" '/^[^ #][^:]*:/{inside=($0 == name)} inside' .gitlab-ci.yml
}
job app-preview | grep -Fq 'backend.actionSentimentReadEnabled="${PREVIEW_ACTION_SENTIMENT_READ_ENABLED:-true}"'
if job production | grep -q 'backend.actionSentimentReadEnabled'; then
  echo 'Production must not opt in until the Mainnet gateway is validated' >&2
  exit 1
fi
