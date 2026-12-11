#!/bin/sh
# Render gateway deployment inputs without obsolete direct-provider settings or
# gateway switches: chain data comes only from the Cardano gateway.
# Never mutate the CI file variable or print its contents.
set +x
set -eu
if [ "$#" -lt 2 ] || [ "$#" -gt 3 ] || [ ! -r "$1" ] || [ "$1" = "$2" ]; then
  echo 'ERROR: separate readable source and output paths are required.' >&2
  exit 1
fi
if [ "$#" -eq 3 ]; then
  case $3 in
    --backend|--backend-preview) ;;
    *) echo 'ERROR: expected --backend or --backend-preview.' >&2; exit 1 ;;
  esac
fi

umask 077
awk '
  /^(BLOCKFROST_NETWORK_URL|BLOCKFROST_NETWORK_PROJECT_ID|BLOCKFROST_NETWORK_URL_FALLBACK|BLOCKFROST_NETWORK_PROJECT_ID_FALLBACK)=/ { next }
  /^(GOVERNANCE_TIP_GATEWAY|COMMITTEE_GATEWAY|DREP_VOTES_GATEWAY|DREP_DIRECTORY_GATEWAY|DREP_DIRECTORY_SNAPSHOT_GATEWAY|DREP_PROFILE_GATEWAY|DREP_VOTING_POWER_HISTORY_ENABLED|DREP_NETWORK_VOTING_POWER_HISTORY_ENABLED)=/ { next }
  { print }
' "$1" > "$2"
