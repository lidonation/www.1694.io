#!/bin/sh
# Render gateway deployment inputs without obsolete direct-provider settings.
# Never mutate the CI file variable or print its contents.
set +x
set -eu
if [ "$#" -lt 2 ] || [ "$#" -gt 3 ] || [ ! -r "$1" ] || [ "$1" = "$2" ]; then
  echo 'ERROR: separate readable source and output paths are required.' >&2
  exit 1
fi

flag=
if [ "$#" -eq 3 ]; then
  if [ "$3" != '--backend' ]; then
    echo 'ERROR: the only supported option is --backend.' >&2
    exit 1
  fi
  flag=${GOVERNANCE_TIP_GATEWAY:-}
  case $flag in
    true|false|'') ;;
    *) echo 'ERROR: GOVERNANCE_TIP_GATEWAY must be true or false.' >&2; exit 1 ;;
  esac
fi

umask 077
awk -v flag="$flag" '
  /^(BLOCKFROST_NETWORK_URL_FALLBACK|BLOCKFROST_NETWORK_PROJECT_ID_FALLBACK)=/ { next }
  flag != "" && /^GOVERNANCE_TIP_GATEWAY=/ { next }
  { print }
  END { if (flag != "") print "GOVERNANCE_TIP_GATEWAY=" flag }
' "$1" > "$2"
