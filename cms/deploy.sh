#!/bin/sh
set +x
set -eu

if [ "$#" -ne 4 ]; then
  echo 'Usage: sh cms/deploy.sh render|apply preview|production OPS_VALUES IMAGE' >&2
  exit 2
fi

mode=$1
scope=$2
values=$3
image=$4
case "$mode" in
  render|apply) ;;
  *) echo 'Choose render or apply.' >&2; exit 2 ;;
esac
case "$scope" in
  preview|production) ;;
  *) echo 'Choose preview or production.' >&2; exit 2 ;;
esac
[ -f "$values" ] && [ -r "$values" ] || { echo 'A local, readable Ops values file is required.' >&2; exit 2; }
# Restrict Helm's --set-string input to the project registry image emitted by build_payload.
if ! printf '%s\n' "$image" | LC_ALL=C grep -Exq 'registry\.2lovelaces\.io/voltaire/www\.1694\.io/1694-payload:[a-f0-9]{40}@sha256:[a-f0-9]{64}' ||
    [ "$(printf '%s' "$image" | wc -l)" -ne 0 ]; then
  echo 'Use the commit-tagged, digest-pinned project 1694-payload image from build_payload.' >&2
  exit 2
fi

chart=$(CDPATH='' cd -- "$(dirname -- "$0")/chart" && pwd)
# The CMS release sits beside the app release in the same namespace.
case "$scope" in
  preview) namespace=voltaire-preview ;;
  production) namespace=voltaire ;;
esac
if [ "$mode" = render ]; then
  exec helm template cms "$chart" --namespace "$namespace" \
    --values "$values" --values "$chart/values.$scope.yaml" --set-string "image=$image"
fi

: "${KUBE_CONTEXT:?Set KUBE_CONTEXT to the reviewed Ops context}"
: "${PAYLOAD_CHANGE_REF:?Set PAYLOAD_CHANGE_REF to the approved change record}"
if [ "$scope" = production ]; then
  if [ "${PAYLOAD_PREVIEW_IMAGE:-}" != "$image" ]; then
    echo 'Production requires the exact image reference from the approved Preview rehearsal.' >&2
    exit 2
  fi
  : "${PAYLOAD_PREVIEW_EVIDENCE:?Set PAYLOAD_PREVIEW_EVIDENCE to the reviewed Preview evidence reference}"
fi

# Record the approval references in helm history. No --create-namespace:
# the app pipeline owns the namespace.
description="change $PAYLOAD_CHANGE_REF"
[ "$scope" = preview ] || description="$description; preview evidence $PAYLOAD_PREVIEW_EVIDENCE"
exec helm upgrade --install cms "$chart" --kube-context "$KUBE_CONTEXT" --namespace "$namespace" \
  --reset-values --values "$values" --values "$chart/values.$scope.yaml" --set-string "image=$image" \
  --description "$description" --wait --timeout 15m
