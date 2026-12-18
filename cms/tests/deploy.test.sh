#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
image=registry.2lovelaces.io/voltaire/www.1694.io/1694-payload:0123456789abcdef0123456789abcdef01234567@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
values="$scratch/ops-values.yaml"
cat > "$values" <<'YAML'
# The repo profile must win if environment fields appear in the Ops overlay.
enabled: false
environment: incorrect
sessionSecret: cms-session
runtimeConfig:
  readTokenSecret: cms-read
  network: invalid
  allowFrom:
    namespace: incorrect
workstreams:
  allowFrom:
    namespace: incorrect
siteDisplay:
  frontendNamespace: incorrect
database:
  backup:
    destination: s3://payload-fixture
    endpoint: https://backup.example.test
    credentialsSecret: cms-backup
YAML
for scope in preview production; do
  case "$scope" in
    preview) app=voltaire-preview; network=preview ;;
    production) app=voltaire; network=mainnet ;;
  esac
  sh cms/deploy.sh render "$scope" "$values" "$image" > "$scratch/$scope"
  # The CMS shares the environment's app namespace.
  grep -Fxq "  namespace: $app" "$scratch/$scope"
  ! grep -q 'voltaire-cms-' "$scratch/$scope" || exit 1
  grep -Fq "destinationPath: \"s3://payload-fixture/$app\"" "$scratch/$scope"
  grep -A1 'name: RUNTIME_CONFIG_NETWORK' "$scratch/$scope" | grep -Fq "value: \"$network\""
  [ "$(grep -Fc "kubernetes.io/metadata.name: \"$app\"" "$scratch/$scope")" -eq 4 ]
  grep -Fq "http://www-1694-backend-service.$app.svc.cluster.local" "$scratch/$scope"
  [ "$(grep -Fc "image: \"$image\"" "$scratch/$scope")" -eq 2 ]
  ! grep -Eq '^kind: (Ingress|HTTPRoute|Secret)$|incorrect' "$scratch/$scope" || exit 1
done

mkdir "$scratch/bin"
export HELM_CALLS="$scratch/helm-calls"
cat > "$scratch/bin/helm" <<'SH'
#!/bin/sh
printf '%s\n' "$*" >> "$HELM_CALLS"
SH
chmod +x "$scratch/bin/helm"
PATH="$scratch/bin:$PATH"
export PATH
export KUBE_CONTEXT=reviewed-ops PAYLOAD_CHANGE_REF=change-123
unset PAYLOAD_PREVIEW_IMAGE PAYLOAD_PREVIEW_EVIDENCE
reject() {
  if sh cms/deploy.sh "$@" > "$scratch/rejected" 2>&1; then
    echo 'Unexpectedly accepted deployment arguments' >&2
    exit 1
  fi
  [ ! -e "$HELM_CALLS" ]
}
reject render qa "$values" "$image"
reject render preview "$values" "registry.example.test/voltaire/www.1694.io/1694-payload:${image#*:}"
reject apply preview "$values" "$image,enabled=false"
reject apply preview "$values" "$(printf '%s\n%s' "$image" 'another line')"
reject apply production "$values" "$image"
export PAYLOAD_PREVIEW_IMAGE="${image%:*}:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
export PAYLOAD_PREVIEW_EVIDENCE=preview-rehearsal-123
reject apply production "$values" "$image"
export PAYLOAD_PREVIEW_IMAGE="$image"
unset PAYLOAD_PREVIEW_EVIDENCE
reject apply production "$values" "$image"
export PAYLOAD_PREVIEW_EVIDENCE=preview-rehearsal-123
KUBE_CONTEXT='' reject apply production "$values" "$image"
PAYLOAD_CHANGE_REF='' reject apply production "$values" "$image"

for scope in preview production; do
  sh cms/deploy.sh apply "$scope" "$values" "$image"
  [ "$(wc -l < "$HELM_CALLS")" -eq 1 ]
  case "$scope" in
    preview) app=voltaire-preview ;;
    production) app=voltaire ;;
  esac
  grep -Eq '^upgrade --install cms .*--kube-context reviewed-ops --namespace '"$app"' .*--wait --timeout 15m$' "$HELM_CALLS"
  case "$scope" in
    preview) grep -Fq -- '--description change change-123 --wait' "$HELM_CALLS" ;;
    production) grep -Fq -- '--description change change-123; preview evidence preview-rehearsal-123 --wait' "$HELM_CALLS" ;;
  esac
  ! grep -q -- '--create-namespace' "$HELM_CALLS" || exit 1
  rm "$HELM_CALLS"
done

echo 'Payload deploy renders, scope isolation and apply guards passed'
