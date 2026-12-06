#!/bin/sh
# Render gateway deployment inputs without obsolete direct-provider settings.
# Never mutate the CI file variable or print its contents.
set +x
set -eu
if [ "$#" -lt 2 ] || [ "$#" -gt 3 ] || [ ! -r "$1" ] || [ "$1" = "$2" ]; then
  echo 'ERROR: separate readable source and output paths are required.' >&2
  exit 1
fi

tip=
snapshot=
if [ "$#" -eq 3 ]; then
  case $3 in
    --backend) ;;
    --backend-preview) snapshot=${DREP_DIRECTORY_SNAPSHOT_GATEWAY:-} ;;
    *) echo 'ERROR: expected --backend or --backend-preview.' >&2; exit 1 ;;
  esac
  tip=${GOVERNANCE_TIP_GATEWAY:-}
fi

case $tip in
  true|false|'') ;;
  *) echo 'ERROR: GOVERNANCE_TIP_GATEWAY must be true or false.' >&2; exit 1 ;;
esac
case $snapshot in
  true|false|'') ;;
  *) echo 'ERROR: DREP_DIRECTORY_SNAPSHOT_GATEWAY must be true or false.' >&2; exit 1 ;;
esac

umask 077
awk -v tip="$tip" -v snapshot="$snapshot" '
  /^(BLOCKFROST_NETWORK_URL_FALLBACK|BLOCKFROST_NETWORK_PROJECT_ID_FALLBACK)=/ { next }
  tip != "" && /^GOVERNANCE_TIP_GATEWAY=/ { next }
  snapshot != "" && /^DREP_DIRECTORY_SNAPSHOT_GATEWAY=/ { next }
  { print }
  END {
    if (tip != "") print "GOVERNANCE_TIP_GATEWAY=" tip
    if (snapshot != "") print "DREP_DIRECTORY_SNAPSHOT_GATEWAY=" snapshot
  }
' "$1" > "$2"
