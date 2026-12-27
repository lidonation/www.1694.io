#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
image="registry.example.test/1694-payload:fixture@sha256:$(printf '%064d' 1)"
# The CMS shares each environment's app namespace.
namespace_for() {
  case "$1" in
    preview) echo voltaire-preview ;;
    production) echo voltaire ;;
  esac
}
render() {
  env=$1
  shift
  helm template cms chart -n "${CMS_NAMESPACE:-$(namespace_for "$env")}" --set enabled=true --set environment="$env" \
    --set image="$image" --set sessionSecret=session --set database.backup.destination=s3://payload \
    --set database.backup.endpoint=https://backup.example.test --set database.backup.credentialsSecret=barman "$@"
}
helm template cms chart > "$scratch/off"
! grep -q '^kind:' "$scratch/off" || exit 1
for env in preview production; do
  render "$env" > "$scratch/$env"
  grep -q 'kind: ScheduledBackup' "$scratch/$env"
  grep -q 'kind: ObjectStore' "$scratch/$env"
  grep -q 'kind: NetworkPolicy' "$scratch/$env"
  grep -q 'ingress: \[\]' "$scratch/$env"
  grep -q 'type: ClusterIP' "$scratch/$env"
  grep -q 'enableSuperuserAccess: false' "$scratch/$env"
  grep -q "destinationPath: \"s3://payload/$(namespace_for "$env")\"" "$scratch/$env"
  [ "$(grep -F -c "image: \"$image\"" "$scratch/$env")" -eq 2 ]
  grep -q 'args: \["./node_modules/.bin/payload", "migrate"\]' "$scratch/$env"
  grep -q 'path: /health/live' "$scratch/$env"
  grep -q 'path: /health/ready' "$scratch/$env"
  ! grep -Eq '^kind: (Ingress|HTTPRoute|Secret)$|envFrom:|image: .+:latest' "$scratch/$env" || exit 1
done
if render production --set environment=preview > "$scratch/bad" 2>&1; then exit 1; fi
grep -q "environment's app namespace" "$scratch/bad"
if render preview --set environment=production > "$scratch/bad" 2>&1; then exit 1; fi
grep -q "environment's app namespace" "$scratch/bad"
if CMS_NAMESPACE=voltaire-cms-preview render preview > "$scratch/bad" 2>&1; then exit 1; fi
grep -q "environment's app namespace" "$scratch/bad"
if render preview --set environment=staging > "$scratch/bad" 2>&1; then exit 1; fi
if render preview --set image=registry.example.test/payload:unpinned > "$scratch/bad" 2>&1; then exit 1; fi
grep -q 'sha256 digest' "$scratch/bad"
if render preview --set database.backup.credentialsSecret= > "$scratch/bad" 2>&1; then exit 1; fi
grep -q 'backup Secret name is required' "$scratch/bad"
runtime="--set runtimeConfig.network=preview --set runtimeConfig.readTokenSecret=runtime-read --set runtimeConfig.allowFrom.namespace=voltaire-preview --set runtimeConfig.allowFrom.podLabels.app=nestjs --set runtimeConfig.allowFrom.podLabels.service=backend"
# shellcheck disable=SC2086
render preview $runtime > "$scratch/runtime"
! grep -q 'ingress: \[\]' "$scratch/runtime" || exit 1
grep -q 'kubernetes.io/metadata.name: "voltaire-preview"' "$scratch/runtime"
grep -q 'matchLabels: {"app":"nestjs","service":"backend"}' "$scratch/runtime"
! grep -q '"service":"queue"' "$scratch/runtime" || exit 1
[ "$(grep -c 'name: RUNTIME_CONFIG_READ_TOKEN' "$scratch/runtime")" -eq 1 ]
awk '/- name: payload$/{inside=1} inside && /RUNTIME_CONFIG_NETWORK/{found=1} END{exit !found}' "$scratch/runtime"
! grep -q 'RUNTIME_CONFIG' "$scratch/preview" || exit 1
# shellcheck disable=SC2086
if render preview $runtime --set runtimeConfig.network=staging > "$scratch/bad" 2>&1; then exit 1; fi
grep -q 'preview or mainnet' "$scratch/bad"
if render preview --set runtimeConfig.network=preview > "$scratch/bad" 2>&1; then exit 1; fi
grep -q 'together' "$scratch/bad"
# shellcheck disable=SC2086
render preview $runtime --set runtimeConfig.observerService=app-backend --set runtimeConfig.promotionKeySecret=promotion-signing > "$scratch/observer"
grep -q 'http://app-backend.voltaire-preview.svc.cluster.local' "$scratch/observer"
grep -q 'port: 8000, protocol: TCP' "$scratch/observer"
grep -q 'key: RUNTIME_CONFIG_PROMOTION_PRIVATE_KEY' "$scratch/observer"
# Each environment admits the queue pods to the settings port only; the CMS still
# observes the backend alone.
for env in preview production; do
  render "$env" -f "chart/values.$env.yaml" --set runtimeConfig.readTokenSecret=runtime-read > "$scratch/queue"
  queue_rules=$(awk '/^kind: /{policy=($2=="NetworkPolicy")} /^  egress:/{policy=0} policy' "$scratch/queue" |
    awk '/- from:/{on=0} /matchLabels: [{]"app":"nestjs","service":"queue"[}]/{on=1} on && /port:/')
  [ "$queue_rules" = '        - {port: 3000, protocol: TCP}' ]
  [ "$(grep -c '"service":"queue"' "$scratch/queue")" -eq 1 ]
  grep -q 'port: 8000, protocol: TCP' "$scratch/queue"
done
# shellcheck disable=SC2086
render production $runtime --set runtimeConfig.network=mainnet --set runtimeConfig.promotionKeySecret=promotion-verify > "$scratch/promote"
grep -q 'key: RUNTIME_CONFIG_PROMOTION_PUBLIC_KEY' "$scratch/promote"
! grep -q 'PROMOTION_PRIVATE_KEY' "$scratch/promote" || exit 1
render preview --set siteDisplay.frontendNamespace=voltaire-preview > "$scratch/display"
grep -q 'name: cms-payload-site-display' "$scratch/display"
grep -q 'kubernetes.io/metadata.name: "voltaire-preview"' "$scratch/display"
grep -q 'matchLabels: {app: nextjs, service: "frontend"}' "$scratch/display"
! grep -q 'cms-payload-site-display' "$scratch/preview" || exit 1
# shellcheck disable=SC2086
render preview $runtime --set workstreams.allowFrom.namespace=voltaire-preview \
  --set workstreams.allowFrom.podLabels.app=nextjs --set workstreams.allowFrom.podLabels.service=frontend > "$scratch/workstreams"
grep -q 'matchLabels: {"app":"nextjs","service":"frontend"}' "$scratch/workstreams"
grep -q 'matchLabels: {"app":"nestjs","service":"backend"}' "$scratch/workstreams"
if render preview --set workstreams.allowFrom.namespace=voltaire-preview > "$scratch/bad" 2>&1; then exit 1; fi
grep -q 'workstreams needs allowFrom namespace and podLabels together' "$scratch/bad"
# External model views (docs/specs/cms-external-models.md): optional, all-or-nothing.
! grep -Eq 'CMS_GATEWAY|CMS_EXTERNAL_DB|port: 8080|kind: Job' "$scratch/runtime" || exit 1
gateway="--set gateway.url=http://koios-gateway-preview-koios-gateway.koios-gateway.svc.cluster.local --set gateway.projectIdSecret=cms-gateway --set gateway.allowTo.namespace=koios-gateway --set gateway.allowTo.podLabels.app\.kubernetes\.io/instance=koios-gateway-preview"
external="--set externalDb.secret=cms-external-db --set externalDb.cluster=www-1694-cnpg-cluster"
# shellcheck disable=SC2086
render preview $runtime $gateway $external > "$scratch/external"
grep -q 'value: "http://koios-gateway-preview-koios-gateway.koios-gateway.svc.cluster.local"' "$scratch/external"
awk '/name: CMS_GATEWAY_PROJECT_ID/{found=1} found && /name: "cms-gateway"/{ok=1} END{exit !ok}' "$scratch/external"
for key in host port dbname username password; do grep -q "key: $key" "$scratch/external"; done
grep -q 'kubernetes.io/metadata.name: "koios-gateway"' "$scratch/external"
grep -q 'matchLabels: {"app.kubernetes.io/instance":"koios-gateway-preview"}' "$scratch/external"
grep -q 'port: 8080, protocol: TCP' "$scratch/external"
grep -q 'matchLabels: {cnpg.io/cluster: "www-1694-cnpg-cluster"}' "$scratch/external"
[ "$(awk '/- name: payload$/{inside=1} inside && /CMS_GATEWAY_URL/' "$scratch/external" | wc -l)" -eq 1 ]
# Only the grants Job gets the app database owner's login.
awk 'BEGIN{RS="---\n"} /kind: Job/' "$scratch/external" > "$scratch/grants"
grep -q 'helm.sh/hook: post-install,post-upgrade' "$scratch/grants"
grep -qF 'command: ["node", "scripts/app-models.mjs", "apply", "$(CMS_EXTERNAL_DB_USER)"]' "$scratch/grants"
[ "$(grep -c 'name: "www-1694-cnpg-cluster-app"' "$scratch/grants")" -eq 5 ]
[ "$(grep -c 'name: "www-1694-cnpg-cluster-app"' "$scratch/external")" -eq 5 ]
# shellcheck disable=SC2086
if render preview $runtime --set gateway.url=http://gateway.test > "$scratch/bad" 2>&1; then exit 1; fi
grep -q 'gateway needs url, projectIdSecret and allowTo namespace and podLabels together' "$scratch/bad"
# shellcheck disable=SC2086
if render preview $gateway > "$scratch/bad" 2>&1; then exit 1; fi
grep -q 'gateway needs runtimeConfig.network' "$scratch/bad"
# shellcheck disable=SC2086
if render preview $runtime $gateway --set gateway.url=http://gateway.test/api/v0 > "$scratch/bad" 2>&1; then exit 1; fi
grep -q 'gateway.url must be an HTTP(S) origin' "$scratch/bad"
# shellcheck disable=SC2086
if render production $runtime --set runtimeConfig.network=mainnet $gateway > "$scratch/bad" 2>&1; then exit 1; fi
grep -q 'gateway.url names a different network' "$scratch/bad"
if render preview --set externalDb.secret=cms-external-db > "$scratch/bad" 2>&1; then exit 1; fi
grep -q 'externalDb needs secret and cluster together' "$scratch/bad"
echo 'Payload chart defaults, pinning, app-namespace guard, backup, network readers, external models and probes passed'
