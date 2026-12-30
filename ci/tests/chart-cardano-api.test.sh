#!/bin/sh
# Exercise the actual chart with dummy env files; no cluster access.
set -eu
here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM
cp -R "$here/../../chart" "$tmp/chart"
# Existing environment entries must not shadow the explicitly selected route/key.
printf 'CARDANO_API_URL=https://public.example/api/v0\nCARDANO_API_PROJECT_ID=gateway-key\n' > "$tmp/chart/backend_env"
printf 'CARDANO_API_URL=https://wrong.example/api/v0\nCARDANO_API_PROJECT_ID=wrong-key\n' > "$tmp/chart/queue_env"
# Old file variables must not override the switch or leak it to the queue.
for env_file in backend frontend global queue; do
  printf 'TREASURY_DREP_TURNOUT_ENABLED=legacy\nPREVIEW_DELEGATION_STAKE_ENABLED=legacy\nDELEGATION_STAKE_ENABLED=legacy\n' >> "$tmp/chart/${env_file}_env"
done
# The public API has its own test, chart-public-api.test.py.
render() {
  helm template www-1694 "$tmp/chart" \
    --set publicApi.enabled=false \
    --set-string ipfs.clusterApiUrl=dummy,ipfs.clusterApiUser=dummy,ipfs.clusterApiPassword=dummy,ipfs.gatewayUrl=dummy "$@"
}
document() {
  awk -v src="www-1694/templates/$2" '/^---$/{p=0} /^# Source: /{p=($3==src)} p' "$1"
}
assert_turnout() {
  input=$1
  expected=$2
  document "$input" configmap.analytics.yaml > "$tmp/analytics"
  grep -Fx 'kind: ConfigMap' "$tmp/analytics" > /dev/null
  grep -Fx '  name: "www-1694-analytics"' "$tmp/analytics" > /dev/null
  grep -Fx "  TREASURY_DREP_TURNOUT_ENABLED: \"$expected\"" "$tmp/analytics" > /dev/null
  test "$(grep -c 'TREASURY_DREP_TURNOUT_ENABLED' "$input")" -eq 1
  for app in frontend backend; do
    document "$input" "deployment.$app.yaml" > "$tmp/deployment"
    # The chart flag must come after the Secrets in the app container's envFrom.
    if ! awk '
      /^          [a-zA-Z]/{in_env_from=($1=="envFrom:")}
      in_env_from && /^            - /{ref=$2; name=""}
      in_env_from && /^                name: /{name=$2}
      END{exit !(ref=="configMapRef:" && name=="\"www-1694-analytics\"")}
    ' "$tmp/deployment"; then
      echo "$app must load the analytics ConfigMap last in envFrom" >&2
      exit 1
    fi
    grep -E '^        checksum/analytics: "[a-f0-9]{64}"$' "$tmp/deployment"
  done
  document "$input" deployment.queue.yaml > "$tmp/queue"
  if grep -F 'www-1694-analytics' "$tmp/queue"; then
    echo 'Queue must not source the analytics ConfigMap' >&2; exit 1
  fi
}
for network in preview mainnet; do
  set -- -f "$tmp/chart/values.contabo.yaml"
  if [ "$network" = mainnet ]; then set -- -f "$tmp/chart/values.prod.yaml" "$@"; fi
  render "$@" > "$tmp/out"
  for component in backend queue; do
    document "$tmp/out" "deployment.$component.yaml" > "$tmp/deployment"
    grep -A1 'name: CARDANO_NETWORK$' "$tmp/deployment" | grep -qF "value: \"$network\"" || {
      echo "$component must run on the chart's $network network" >&2; exit 1
    }
    grep -A1 'name: CARDANO_API_URL$' "$tmp/deployment" | grep -F "http://koios-gateway-$network-koios-gateway.koios-gateway.svc.cluster.local/api/v0" > /dev/null
    # The gateway enforces provider limits; the app has no accounting mode.
    if grep -F 'CARDANO_QUOTA_ACCOUNTING' "$tmp/deployment"; then
      echo "$component must not select an application quota accounting mode" >&2; exit 1
    fi
    grep -A5 'name: CARDANO_API_PROJECT_ID$' "$tmp/deployment" > "$tmp/keyref"
    grep -F 'valueFrom:' "$tmp/keyref" > /dev/null
    grep -F 'name: www-1694-backend-secrets' "$tmp/keyref" > /dev/null
    grep -F 'key: CARDANO_API_PROJECT_ID' "$tmp/keyref" > /dev/null
    if grep -F 'optional: true' "$tmp/keyref"; then echo 'Gateway key must not be optional' >&2; exit 1; fi
  done
  # Treasury tracking (#867) reads Mainnet on both, and only Mainnet reuses the site's key.
  document "$tmp/out" deployment.queue.yaml > "$tmp/deployment"
  grep -A1 'name: TREASURY_TRACKING_NETWORK$' "$tmp/deployment" | grep -qF 'value: "mainnet"'
  grep -A1 'name: TREASURY_TRACKING_API_URL$' "$tmp/deployment" | grep -qF 'http://koios-gateway-mainnet-koios-gateway.koios-gateway.svc.cluster.local/api/v0'
  if [ "$network" = mainnet ]; then
    grep -A4 'name: TREASURY_TRACKING_API_PROJECT_ID$' "$tmp/deployment" | grep -qF 'key: CARDANO_API_PROJECT_ID'
  elif grep -F 'name: TREASURY_TRACKING_API_PROJECT_ID' "$tmp/deployment"; then
    echo "Preview's own key does not open the Mainnet gateway" >&2; exit 1
  fi
  document "$tmp/out" deployment.frontend.yaml > "$tmp/frontend"
  if grep -E 'CARDANO_API_|backend-secrets|queue-secrets|koios-gateway' "$tmp/frontend"; then
    echo 'Gateway configuration leaked to frontend' >&2; exit 1
  fi
  assert_turnout "$tmp/out" true > "$tmp/on-checksums"
  render "$@" --set analytics.treasuryDRepTurnoutEnabled=false > "$tmp/off"
  assert_turnout "$tmp/off" false > "$tmp/off-checksums"
  # Both fixed-image pod templates must change when the switch is flipped.
  paste "$tmp/on-checksums" "$tmp/off-checksums" | awk '$2==$4{exit 1} END{if (NR!=2) exit 1}'
done
render > "$tmp/off"
render --set analytics.previewDelegationStakeEnabled=true > "$tmp/on"
for state in off on; do
  case "$state" in off) flag=false ;; on) flag=true ;; esac
  document "$tmp/$state" configmap.analytics.yaml | grep -Fx "  PREVIEW_DELEGATION_STAKE_ENABLED: \"$flag\"" > /dev/null
  test "$(grep -c PREVIEW_DELEGATION_STAKE_ENABLED "$tmp/$state")" -eq 1
done
if render --set-string analytics.treasuryDRepTurnoutEnabled=true > "$tmp/out" 2>&1; then
  echo 'Accepted non-boolean Treasury turnout setting' >&2; exit 1
fi
grep -F 'treasuryDRepTurnoutEnabled' "$tmp/out" > /dev/null
# Reusing old values without the new setting must not silently enable turnout.
render --set analytics=null > "$tmp/off"
assert_turnout "$tmp/off" false > /dev/null
for network in '' invalid 'https://cardanoapis.2lovelaces.com' 'mainnet/api/v0'; do
  if render --set-string "cardanoApi.network=$network" > "$tmp/out" 2>&1; then
    echo "Accepted invalid gateway network: $network" >&2; exit 1
  fi
  grep -F 'cardanoApi.network must be preview or mainnet' "$tmp/out" > /dev/null
done
if render --set-string queue.treasuryTrackingNetwork=preprod > "$tmp/out" 2>&1; then
  echo 'Accepted invalid treasury tracking network' >&2; exit 1
fi
grep -F 'queue.treasuryTrackingNetwork must be empty, preview or mainnet' "$tmp/out" > /dev/null
# The Sundae read (#874) is on unless a release says false, old values without it included.
for setting in true false null; do
  case "$setting" in false) flag=false ;; *) flag=true ;; esac
  render --set queue.sundaeSyncEnabled="$setting" > "$tmp/out"
  grep -A1 'name: SUNDAE_SYNC_ENABLED$' "$tmp/out" | grep -qF "value: \"$flag\""
done
# Legacy releases upgraded using --reuse-values should fail with actionable guidance.
if render --set cardanoApi=null > "$tmp/out" 2>&1; then
  echo 'Missing network was silently accepted' >&2; exit 1
fi
grep -F 'cardanoApi.network must be preview or mainnet' "$tmp/out" > /dev/null
echo 'chart-cardano-api: preview/mainnet routing, key references, frontend isolation and turnout settings passed'

# The shared switch works independently on both networks and overrides legacy Preview.
for network in preview mainnet; do
  for flag in true false; do
    render --set cardanoApi.network="$network" --set analytics.previewDelegationStakeEnabled=true --set analytics.delegationStakeEnabled="$flag" > "$tmp/out"
    document "$tmp/out" configmap.analytics.yaml | grep -Fx "  DELEGATION_STAKE_ENABLED: \"$flag\"" >/dev/null
    test "$(grep -c '  DELEGATION_STAKE_ENABLED:' "$tmp/out")" -eq 1
  done
done
render > "$tmp/out"
! grep -q '^  DELEGATION_STAKE_ENABLED:' "$tmp/out"
if render --set-string analytics.delegationStakeEnabled=true > "$tmp/out" 2>&1; then
  echo 'Accepted non-boolean delegation stake setting' >&2; exit 1
fi
for network in preview mainnet; do
  for flag in true false; do
    render --set cardanoApi.network="$network" --set analytics.delegationCountEnabled="$flag" > "$tmp/out"
    document "$tmp/out" configmap.analytics.yaml | grep -Fx "  DELEGATION_COUNT_ENABLED: \"$flag\"" >/dev/null
    test "$(grep -c '  DELEGATION_COUNT_ENABLED:' "$tmp/out")" -eq 1
  done
done

if render --set-string analytics.delegationCountEnabled=true > "$tmp/out" 2>&1; then
  echo 'Accepted non-boolean delegation count setting' >&2; exit 1
fi
for setting in delegationSizesEnabled:DELEGATION_SIZES_ENABLED delegationMovementsEnabled:DELEGATION_MOVEMENTS_ENABLED; do
  value=${setting%%:*} key=${setting#*:}
  for flag in true false; do
    render --set analytics."$value"="$flag" > "$tmp/out"
    document "$tmp/out" configmap.analytics.yaml | grep -Fx "  $key: \"$flag\"" >/dev/null
  done
  render > "$tmp/out"
  document "$tmp/out" configmap.analytics.yaml | grep -Fx "  $key: \"false\"" >/dev/null
  if render --set-string analytics."$value"=true > "$tmp/out" 2>&1; then
    echo "Accepted non-boolean $value" >&2; exit 1
  fi
done
