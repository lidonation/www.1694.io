#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
render() {
  helm template runtime chart \
    --set ipfs.clusterApiUrl=http://ipfs:9094,ipfs.clusterApiUser=fixture,ipfs.clusterApiPassword=fixture,ipfs.gatewayUrl=http://ipfs:8080 \
    "$@"
}
source_url=http://cms-payload.voltaire-preview.svc.cluster.local:3000/runtime-config/current
render > "$scratch/default"
render -f chart/values.prod.yaml > "$scratch/production"
for file in default production; do
  if grep -q 'RUNTIME_CONFIG' "$scratch/$file"; then
    echo "Runtime settings must stay off by default ($file)" >&2
    exit 1
  fi
done
render --set backend.runtimeConfig.sourceUrl=$source_url --set backend.runtimeConfig.readTokenSecret=runtime-read > "$scratch/enabled"
grep -A1 'name: RUNTIME_CONFIG_SOURCE_URL' "$scratch/enabled" | grep -q "value: \"$source_url\""
grep -A4 'name: RUNTIME_CONFIG_READ_TOKEN' "$scratch/enabled" | grep -q 'name: "runtime-read"'
[ "$(awk '/^# Source: /{source=$3} /name: RUNTIME_CONFIG_READ_TOKEN/{print source}' "$scratch/enabled" | xargs)" = 'www-1694/templates/deployment.backend.yaml www-1694/templates/deployment.queue.yaml' ]

# The queue pods read the same live settings as the backend (#806), and hold none
# of the credentials of jobs still to move.
settings='ADDER_NOTIFICATIONS_ENABLED|CARDANO_NETWORK|RUNTIME_CONFIG_SOURCE_URL|RUNTIME_CONFIG_READ_TOKEN'
app_env() {
  awk -v src="# Source: www-1694/templates/deployment.$1.yaml" '/^# Source: /{on=($0==src)} on && /^      containers:/{app=1} /^---/{app=0} on && app' "$scratch/pods"
}
check_pods() {
  network=$1
  shift
  render "$@" --set backend.runtimeConfig.sourceUrl=$source_url --set backend.runtimeConfig.readTokenSecret=runtime-read \
    --set backend.adderNotificationsEnabled=true --set backend.votingCenterWalletSecret=wallet --set signalCli.enabled=true > "$scratch/pods"
  for app in backend queue; do
    app_env $app | awk -v keep="^($settings)\$" '/^            - name: /{on=($3 ~ keep)} /^          [a-z]/{on=0} on' > "$scratch/$app-settings"
  done
  [ "$(grep -c 'name: [A-Z]' "$scratch/queue-settings")" = 4 ]
  grep -Fq "value: \"$network\"" "$scratch/queue-settings"
  cmp "$scratch/backend-settings" "$scratch/queue-settings"
  credentials='NOTIFICATION_TELEGRAM_BOT_TOKEN|NOTIFICATION_DISCORD_BOT_TOKEN|NOTIFICATION_SIGNAL_NUMBER|ADDER_NOTIFICATION_WEBHOOK_SECRET|VOTING_CENTER_PLATFORM_PAYMENT_KEY'
  [ "$(app_env backend | grep -Ec "name: ($credentials)\$")" = 5 ]
  # The platform payment key moved with the survey publisher (#809).
  if app_env queue | grep -v VOTING_CENTER_PLATFORM_PAYMENT_KEY | grep -E "name: ($credentials)\$"; then
    echo "$network queue pods must not hold credentials of jobs that have not moved" >&2
    exit 1
  fi
}
check_pods preview -f chart/values.contabo.yaml
check_pods mainnet -f chart/values.prod.yaml -f chart/values.contabo.yaml
if render --set backend.runtimeConfig.sourceUrl=$source_url > "$scratch/invalid" 2>&1; then
  echo 'A source without a read token Secret must fail' >&2
  exit 1
fi
grep -q 'readTokenSecret is required' "$scratch/invalid"
if render --set backend.runtimeConfig.sourceUrl=http://cms.internal/admin --set backend.runtimeConfig.readTokenSecret=runtime-read > "$scratch/invalid" 2>&1; then
  echo 'Only the runtime-config endpoint may be configured' >&2
  exit 1
fi
grep -q 'sourceUrl' "$scratch/invalid"
echo 'Runtime config chart checks passed'
