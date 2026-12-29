#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
fail() {
  printf '%s\n' "$1" >&2
  exit 1
}
cp -R chart "$work/chart"
file="$work/chart/queue_env"
token=github_pat_fixture01_TOKEN

unset GITHUB_PUBLIC_READ_TOKEN
printf 'A=1\nB=x=y' > "$file"
cp "$file" "$work/before"
sh ci/add-github-read-token.sh "$file" 2> "$work/log"
grep -q 'WARNING: GITHUB_PUBLIC_READ_TOKEN is not set' "$work/log" || fail 'A missing token must be reported'
cmp "$work/before" "$file"

# Twice, so that a value already in the file is replaced rather than repeated.
for GITHUB_PUBLIC_READ_TOKEN in github_pat_old "$token"; do
  export GITHUB_PUBLIC_READ_TOKEN
  sh -xv ci/add-github-read-token.sh "$file" > "$work/log" 2>&1
done
if grep -Fq "$token" "$work/log"; then fail 'The token must not be printed'; fi
printf 'A=1\nB=x=y\nGITHUB_PUBLIC_READ_TOKEN=%s\n' "$token" > "$work/expected"
cmp "$work/expected" "$file"

helm template fixture "$work/chart" \
  --set ipfs.clusterApiUrl=http://ipfs:9094,ipfs.clusterApiUser=fixture,ipfs.clusterApiPassword=fixture,ipfs.gatewayUrl=http://ipfs:8080 > "$work/rendered"
if grep -Fq "$token" "$work/rendered"; then fail 'The token must be only in a Secret'; fi
[ "$(awk '/^# Source: /{source=$3} /GITHUB_PUBLIC_READ_TOKEN/{print source}' "$work/rendered")" = 'www-1694/templates/secret.queue.yaml' ] ||
  fail 'Only the queue Secret may hold the token'
[ "$(awk '/^# Source: /{source=$3} /name: "www-1694-queue-secrets"/{print source}' "$work/rendered" | sort -u | xargs)" = \
  'www-1694/templates/deployment.queue.yaml www-1694/templates/secret.queue.yaml' ] ||
  fail 'Only the queue pods may load that Secret'

cp "$file" "$work/before"
GITHUB_PUBLIC_READ_TOKEN="$(printf 'fixture\nOTHER=1')"
export GITHUB_PUBLIC_READ_TOKEN
if sh ci/add-github-read-token.sh "$file" 2> "$work/log"; then fail 'A token with a second line must be refused'; fi
cmp "$work/before" "$file"

# Both deploys add it, after the env file is in place and before Helm reads it.
[ "$(awk '
  /^[a-z][a-z_-]*:$/ { job=$1; copied=added=0 }
  /cp queue-backend\/\.env\.production \.\/chart\/queue_env$/ { copied=1 }
  /sh ci\/add-github-read-token\.sh \.\/chart\/queue_env$/ { added=copied }
  /helm upgrade \$DEPLOYMENT_NAME/ { if (added) printf "%s", job }
' .gitlab-ci.yml)" = 'app-preview:production:' ] || fail 'Preview and production must both pass the token to the queue'

echo 'github read token: queue-only delivery, quiet output and deploy wiring passed'
