#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
render() {
  helm template budget-urls chart --show-only templates/deployment.queue.yaml \
    --set-string ipfs.clusterApiUrl=fixture,ipfs.clusterApiUser=fixture,ipfs.clusterApiPassword=fixture,ipfs.gatewayUrl=fixture "$@"
}
assert_env() {
  printf '%s\n' "$1" | grep -A1 -F -- "- name: $2" | grep -Fq -- "value: \"$3\""
}
check_network() {
  rendered=$(render "$@")
  assert_env "$rendered" EKKLESIA_API_URL https://intersect.ekklesia.vote/api/v0
  assert_env "$rendered" INTERSECT_PROPOSAL_MODULE_URL https://hydra-voting.intersectmbo.org/api/v0
  assert_env "$rendered" BUDGET_UPSTREAM_SYNC_ENABLED false
}
check_network -f chart/values.contabo.yaml
check_network -f chart/values.prod.yaml -f chart/values.contabo.yaml
assert_env "$(render --set queue.budgetUpstreamSyncEnabled=true)" BUDGET_UPSTREAM_SYNC_ENABLED true
rendered=$(render --set-string queue.ekklesiaApiUrl=https://ekklesia.invalid/api/v0,queue.intersectProposalModuleUrl=https://module.invalid/api/v0)
assert_env "$rendered" EKKLESIA_API_URL https://ekklesia.invalid/api/v0
assert_env "$rendered" INTERSECT_PROPOSAL_MODULE_URL https://module.invalid/api/v0
if render --set-string queue.ekklesiaApiUrl=invalid >/dev/null 2>&1; then
  echo 'Expected schema validation to reject an invalid URL' >&2
  exit 1
fi
