#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
image="registry.example.test/1694-payload:fixture@sha256:$(printf '%064d' 1)"
render() {
  env=$1
  shift
  helm template cms chart -n "voltaire-cms-$env" --set enabled=true --set environment="$env" \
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
  grep -q "destinationPath: \"s3://payload/voltaire-cms-$env\"" "$scratch/$env"
  [ "$(grep -F -c "image: \"$image\"" "$scratch/$env")" -eq 2 ]
  grep -q 'args: \["./node_modules/.bin/payload", "migrate"\]' "$scratch/$env"
  grep -q 'path: /health/live' "$scratch/$env"
  grep -q 'path: /health/ready' "$scratch/$env"
  ! grep -Eq '^kind: (Ingress|HTTPRoute|Secret)$|envFrom:|image: .+:latest' "$scratch/$env" || exit 1
done
if render production --set environment=preview > "$scratch/bad" 2>&1; then exit 1; fi
grep -q 'dedicated namespace' "$scratch/bad"
if render preview --set image=registry.example.test/payload:unpinned > "$scratch/bad" 2>&1; then exit 1; fi
grep -q 'sha256 digest' "$scratch/bad"
if render preview --set database.backup.credentialsSecret= > "$scratch/bad" 2>&1; then exit 1; fi
grep -q 'backup Secret name is required' "$scratch/bad"
echo 'Payload chart defaults, pinning, namespace separation, backup, network, and probes passed'
