#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."

scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
render() {
  helm template drep-notifications chart \
    --set ipfs.clusterApiUrl=http://ipfs:9094,ipfs.clusterApiUser=fixture,ipfs.clusterApiPassword=fixture,ipfs.gatewayUrl=http://ipfs:8080 \
    "$@"
}

check_network() {
  network=$1 magic=$2
  shift 2
  render "$@" > "$scratch/off"
  grep -A1 'name: ADDER_NOTIFICATIONS_ENABLED' "$scratch/off" | grep -q 'value: "false"'
  if grep -Eq 'ADDER_NETWORK_MAGIC|ADDER_NOTIFICATION_WEBHOOK_SECRET|NOTIFICATION_TELEGRAM_' "$scratch/off"; then
    echo "Disabled $network must not reference delivery credentials" >&2
    exit 1
  fi

  render "$@" --set backend.adderNotificationsEnabled=true > "$scratch/on"
  grep -A1 'name: ADDER_NOTIFICATIONS_ENABLED' "$scratch/on" | grep -q 'value: "true"'
  grep -A1 'name: ADDER_NETWORK_MAGIC' "$scratch/on" | grep -q "value: \"$magic\""
  for key in ADDER_NOTIFICATION_WEBHOOK_SECRET NOTIFICATION_TELEGRAM_BOT_TOKEN NOTIFICATION_TELEGRAM_BOT_USERNAME NOTIFICATION_TELEGRAM_WEBHOOK_SECRET; do
    grep -A4 "name: $key" "$scratch/on" | grep -q "name: \"www-1694-notifications-$network\""
    grep -A4 "name: $key" "$scratch/on" | grep -q "key: $key"
  done
  [ "$(awk '/^# Source: /{source=$3} /name: (ADDER_|NOTIFICATION_TELEGRAM_)/{print source}' "$scratch/on" | sort -u)" = 'www-1694/templates/deployment.backend.yaml' ]
}

check_network preview 2 -f chart/values.contabo.yaml
check_network mainnet 764824073 -f chart/values.prod.yaml -f chart/values.contabo.yaml

if render --set backend.adderNotificationsEnabled=typo > "$scratch/bad" 2>&1; then
  echo 'The notification toggle must be boolean' >&2
  exit 1
fi
grep -q adderNotificationsEnabled "$scratch/bad"

# The Preview and production deploy jobs must not share the opt-in variable.
for job in app-preview production; do
  case $job in
    app-preview) flag=PREVIEW_ADDER_NOTIFICATIONS_ENABLED ;;
    production) flag=MAINNET_ADDER_NOTIFICATIONS_ENABLED ;;
  esac
  job_text=$(awk -v job="$job:" '$0==job{active=1; next} active && /^[^[:space:]#]/{exit} active{print}' .gitlab-ci.yml)
  [ "$(printf '%s\n' "$job_text" | grep -c 'backend.adderNotificationsEnabled')" = 1 ]
  printf '%s\n' "$job_text" | grep -Fq 'backend.adderNotificationsEnabled="${'"$flag"':-false}"'
done

echo 'Adder notification rollout chart and CI checks passed'
