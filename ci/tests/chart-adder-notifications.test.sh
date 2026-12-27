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
  network=$1 magic=$2 site=$3 api=$4
  shift 4
  render "$@" > "$scratch/off"
  grep -A1 'name: ADDER_NOTIFICATIONS_ENABLED' "$scratch/off" | grep -q 'value: "false"'
  if grep -Eq 'ADDER_NETWORK_MAGIC|NOTIFICATION_SITE_ORIGIN|ADDER_NOTIFICATION_WEBHOOK_SECRET|NOTIFICATION_TELEGRAM_|NOTIFICATION_DISCORD_|NOTIFICATION_EMAIL_|NOTIFICATION_VAPID_' "$scratch/off"; then
    echo "Disabled $network must not reference delivery credentials" >&2
    exit 1
  fi

  render "$@" --set backend.adderNotificationsEnabled=true > "$scratch/on"
  grep -A1 'name: ADDER_NOTIFICATIONS_ENABLED' "$scratch/on" | grep -q 'value: "true"'
  grep -A1 'name: ADDER_NETWORK_MAGIC' "$scratch/on" | grep -q "value: \"$magic\""
  grep -A1 'name: NOTIFICATION_SITE_ORIGIN' "$scratch/on" | grep -q "value: \"$site\""
  for key in ADDER_NOTIFICATION_WEBHOOK_SECRET NOTIFICATION_TELEGRAM_BOT_TOKEN NOTIFICATION_TELEGRAM_BOT_USERNAME NOTIFICATION_TELEGRAM_WEBHOOK_SECRET; do
    grep -A4 "name: $key" "$scratch/on" | grep -q "name: \"www-1694-notifications-$network\""
    grep -A4 "name: $key" "$scratch/on" | grep -q "key: $key"
  done
  # Discord keys are optional so a network without a Discord app still starts.
  for key in NOTIFICATION_DISCORD_CLIENT_ID NOTIFICATION_DISCORD_CLIENT_SECRET NOTIFICATION_DISCORD_BOT_TOKEN NOTIFICATION_DISCORD_REDIRECT_URI NOTIFICATION_DISCORD_INVITE_URL; do
    grep -A5 "name: $key" "$scratch/on" | grep -q "name: \"www-1694-notifications-$network\""
    grep -A5 "name: $key" "$scratch/on" | grep -q 'optional: true'
  done
  # Email (#768): the backend and the queue sign with one key; only the backend checks bounce reports.
  [ "$(grep -A1 'name: NOTIFICATION_API_ORIGIN' "$scratch/on" | grep -c "value: \"$api\"")" = 2 ]
  for key in NOTIFICATION_EMAIL_SECRET NOTIFICATION_EMAIL_WEBHOOK_SECRET; do
    grep -A5 "name: $key" "$scratch/on" | grep -q "name: \"www-1694-notifications-$network\""
    grep -A5 "name: $key" "$scratch/on" | grep -q 'optional: true'
  done
  [ "$(awk '/^# Source: /{source=$3} /name: NOTIFICATION_EMAIL_SECRET$/{print source}' "$scratch/on" | sort | xargs)" = \
    'www-1694/templates/deployment.backend.yaml www-1694/templates/deployment.queue.yaml' ]
  # Browser notifications (#769): the backend and the queue sign with one optional key.
  grep -A5 'name: NOTIFICATION_VAPID_PRIVATE_KEY' "$scratch/on" | grep -q "name: \"www-1694-notifications-$network\""
  grep -A5 'name: NOTIFICATION_VAPID_PRIVATE_KEY' "$scratch/on" | grep -q 'optional: true'
  [ "$(awk '/^# Source: /{source=$3} /name: NOTIFICATION_VAPID_PRIVATE_KEY$/{print source}' "$scratch/on" | sort | xargs)" = \
    'www-1694/templates/deployment.backend.yaml www-1694/templates/deployment.queue.yaml' ]
  # The webhook's own settings stay with the backend; the queue jobs share the channel settings (#811).
  [ "$(awk '/^# Source: /{source=$3} /name: (ADDER_NETWORK|ADDER_NOTIFICATION_WEBHOOK|NOTIFICATION_TELEGRAM_WEBHOOK|NOTIFICATION_EMAIL_WEBHOOK)/{print source}' "$scratch/on" | sort -u)" = 'www-1694/templates/deployment.backend.yaml' ]
}

check_network preview 2 https://preview.1694.io https://preview-api.1694.io -f chart/values.contabo.yaml
check_network mainnet 764824073 https://www.1694.io https://api.1694.io -f chart/values.prod.yaml -f chart/values.contabo.yaml --set gateway.api=api.1694.io

point=1000.$(printf 'ab%.0s' $(seq 32))

check_stream() {
  network=$1 magic=$2 api=$3 relay=$4 namespace=$5
  shift 5
  render "$@" --set backend.adderNotificationsEnabled=true > "$scratch/no-stream"
  if grep -q 'kind: StatefulSet' "$scratch/no-stream"; then
    echo "The $network feed must stay off until adderStream.enabled" >&2
    exit 1
  fi

  render "$@" --set backend.adderNotificationsEnabled=true,adderStream.enabled=true \
    --set-string adderStream.startPoint="$point",gateway.api="$api" > "$scratch/stream"
  awk '/^# Source: www-1694\/templates\/statefulset.adder.yaml/{on=1; next} /^# Source: /{on=0} on' "$scratch/stream" > "$scratch/sts"
  grep -q 'kind: StatefulSet' "$scratch/sts"
  grep -q 'replicas: 1$' "$scratch/sts"
  for arg in \
    --input=chainsync \
    "--input-chainsync-network=$network" \
    "--input-chainsync-network-magic=$magic" \
    "--input-chainsync-address=$relay" \
    "--input-chainsync-intersect-point=$point" \
    --input-chainsync-state-path=/state/adder/cursor.sqlite \
    --filter-type=input.governance,input.rollback \
    --output=webhook \
    --output-webhook-format=adder \
    "--output-webhook-url=http://www-1694-backend-service.$namespace.svc.cluster.local/notification-events/adder" \
    --output-webhook-username=adder \
    --output-webhook-state-path=/state/adder/webhook-internal.sqlite; do
    grep -Fq -- "- \"$arg\"" "$scratch/sts" || { echo "$network feed is missing $arg" >&2; exit 1; }
  done
  # The feed posts to the backend Service in-cluster; the public URL left it at the mercy of node egress.
  # Adder binds its webhook queue to one URL; the in-cluster URL needs its own state file.
  if grep -Fq 'state-path=/state/adder/webhook.sqlite' "$scratch/sts"; then
    echo "The $network feed must not reuse the public-URL webhook state" >&2
    exit 1
  fi
  if grep -Fq "$api" "$scratch/sts"; then
    echo "The $network feed must not post through the public API" >&2
    exit 1
  fi
  if grep -Eq 'tls-skip-verify|intersect-tip=true|password=' "$scratch/sts"; then
    echo "The $network feed must verify TLS, start at the agreed point and keep its password out of args" >&2
    exit 1
  fi
  grep -A4 'name: OUTPUT_WEBHOOK_PASSWORD' "$scratch/sts" | grep -q "name: \"www-1694-notifications-$network\""
  grep -A4 'name: OUTPUT_WEBHOOK_PASSWORD' "$scratch/sts" | grep -q 'key: ADDER_NOTIFICATION_WEBHOOK_SECRET'
  grep -q 'ReadWriteOncePod' "$scratch/sts"
  # Adder refuses a state directory any other user can write. fsGroup would make it group-writable.
  if grep -q 'fsGroup' "$scratch/sts"; then
    echo "The $network feed volume must not use fsGroup" >&2
    exit 1
  fi
  grep -Fq 'install -d -o 1000 -g 1000 -m 0700 /state/adder' "$scratch/sts"
  grep -Fq 'chmod 0755 /state' "$scratch/sts"
  grep -Fq 'add: ["CHOWN", "FOWNER"]' "$scratch/sts"
  if grep -q 'NOTIFICATION_TELEGRAM_' "$scratch/sts"; then
    echo "The $network feed must not receive Telegram credentials" >&2
    exit 1
  fi
}

check_stream preview 2 preview-api.1694.io \
  lidolovelace-cardano-relay-1-service.lidolovelace-test.svc.cluster.local:3010 voltaire-preview \
  -f chart/values.contabo.yaml
check_stream mainnet 764824073 api.1694.io \
  lidolovelace-cardano-relay-1-service.lidolovelace.svc.cluster.local:3011 voltaire \
  -f chart/values.prod.yaml -f chart/values.contabo.yaml

grep -q 'name: SHELLEY_TRANS_EPOCH' "$scratch/sts" && { echo 'Mainnet keeps Adder genesis defaults' >&2; exit 1; }
render -f chart/values.contabo.yaml --set backend.adderNotificationsEnabled=true,adderStream.enabled=true \
  --set-string adderStream.startPoint="$point" > "$scratch/preview"
grep -A1 'name: SHELLEY_TRANS_EPOCH' "$scratch/preview" | grep -q 'value: "0"'

refuse() {
  reason=$1
  shift
  if render -f chart/values.contabo.yaml "$@" > "$scratch/bad" 2>&1; then
    echo "$reason" >&2
    exit 1
  fi
}
refuse 'The feed must require the backend receiver' --set adderStream.enabled=true --set-string adderStream.startPoint="$point"
refuse 'The feed must require an agreed start point' --set backend.adderNotificationsEnabled=true,adderStream.enabled=true
refuse 'The start point must be <slot>.<hash>' --set backend.adderNotificationsEnabled=true,adderStream.enabled=true --set-string adderStream.startPoint=tip
grep -q startPoint "$scratch/bad"

if render --set backend.adderNotificationsEnabled=typo > "$scratch/bad" 2>&1; then
  echo 'The notification toggle must be boolean' >&2
  exit 1
fi
grep -q adderNotificationsEnabled "$scratch/bad"

check_signal() {
  network=$1
  shift
  render "$@" --set backend.adderNotificationsEnabled=true > "$scratch/no-signal"
  if grep -Eq 'signal-cli|NOTIFICATION_SIGNAL_' "$scratch/no-signal"; then
    echo "Signal must stay off on $network until signalCli.enabled" >&2
    exit 1
  fi
  render "$@" --set backend.adderNotificationsEnabled=true,signalCli.enabled=true > "$scratch/signal"
  awk '/^# Source: www-1694\/templates\/statefulset.signal-cli.yaml/{on=1; next} /^# Source: /{on=0} on' "$scratch/signal" > "$scratch/signal-cli"
  grep -q 'kind: StatefulSet' "$scratch/signal-cli"
  grep -q 'replicas: 1$' "$scratch/signal-cli"
  grep -q 'ReadWriteOncePod' "$scratch/signal-cli"
  # The native image unpacks libsignal into /tmp at start; 64Mi got the pod evicted every minute.
  grep -A2 'name: tmp$' "$scratch/signal-cli" | grep -q 'sizeLimit: 1Gi'
  # The native image has no CA certificates; libsignal crashes for good when a fallback route needs them.
  grep -Fq 'command: ["cp", "/etc/ssl/certs/ca-certificates.crt", "/ca/"]' "$scratch/signal-cli" || { echo "$network signal-cli must get CA certificates" >&2; exit 1; }
  # busybox has none to copy.
  if grep -q 'busybox' "$scratch/signal-cli"; then echo "$network signal-cli needs an init image with CA certificates" >&2; exit 1; fi
  grep -A1 'mountPath: /etc/ssl/certs$' "$scratch/signal-cli" | grep -q 'readOnly: true'
  # The daemon must mount the volume that the init container fills.
  for path in /ca /etc/ssl/certs; do
    grep -B1 "mountPath: $path\$" "$scratch/signal-cli" | grep -q 'name: ca-certificates$' || { echo "$network signal-cli must mount the CA certificates volume at $path" >&2; exit 1; }
  done
  for arg in '--account=$(SIGNAL_NUMBER)' daemon --http=0.0.0.0:8080 --receive-mode=manual; do
    grep -Fq -- "- $arg" "$scratch/signal-cli" || { echo "$network signal-cli is missing $arg" >&2; exit 1; }
  done
  grep -A4 'name: SIGNAL_NUMBER' "$scratch/signal-cli" | grep -q "name: \"www-1694-notifications-$network\""
  grep -A4 'name: SIGNAL_NUMBER' "$scratch/signal-cli" | grep -q 'key: NOTIFICATION_SIGNAL_NUMBER'
  # The daemon has no authentication: only the backend and queue pods may reach it.
  grep -q 'kind: NetworkPolicy' "$scratch/signal-cli"
  callers=$(awk '/^  ingress:/{on=1} /^  egress:/{on=0} on && /service:/{print $2}' "$scratch/signal-cli" | xargs)
  [ "$callers" = 'backend queue' ]
  if grep -Eq 'NOTIFICATION_TELEGRAM_|NOTIFICATION_DISCORD_|ADDER_NOTIFICATION_WEBHOOK_SECRET' "$scratch/signal-cli"; then
    echo "$network signal-cli must get only its number" >&2
    exit 1
  fi
  grep -A1 'name: NOTIFICATION_SIGNAL_RPC_URL' "$scratch/signal" | grep -q 'value: "http://www-1694-signal-cli:8080"'
  grep -A4 'name: NOTIFICATION_SIGNAL_NUMBER' "$scratch/signal" | grep -q "name: \"www-1694-notifications-$network\""
  # The backend links and tests; the queue pods send and read replies (#810).
  [ "$(awk '/^# Source: /{source=$3} /name: NOTIFICATION_SIGNAL_(RPC_URL|NUMBER)$/{print source}' "$scratch/signal" | sort | uniq -c | xargs)" = \
    '2 www-1694/templates/deployment.backend.yaml 2 www-1694/templates/deployment.queue.yaml' ]
  # A backup Secret, when present, restores the account onto an empty volume only.
  grep -A3 "secretName: \"www-1694-signal-backup-$network\"" "$scratch/signal-cli" | grep -q 'optional: true'
  grep -Fq 'tar -xzf /restore/signal-cli-data.tar.gz -C /state' "$scratch/signal-cli"
}

check_signal preview -f chart/values.contabo.yaml
check_signal mainnet -f chart/values.prod.yaml -f chart/values.contabo.yaml
refuse 'signal-cli must require the backend sender' --set signalCli.enabled=true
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
  stream=${flag%NOTIFICATIONS_ENABLED}STREAM_ENABLED start=${flag%NOTIFICATIONS_ENABLED}START_POINT
  printf '%s\n' "$job_text" | grep -Fq 'adderStream.enabled="${'"$stream"':-false}"'
  printf '%s\n' "$job_text" | grep -Fq 'adderStream.startPoint="${'"$start"':-}"'
  signal=${flag%ADDER_NOTIFICATIONS_ENABLED}SIGNAL_ENABLED
  printf '%s\n' "$job_text" | grep -Fq 'signalCli.enabled="${'"$signal"':-false}"'
done

echo 'Adder notification rollout chart and CI checks passed'
