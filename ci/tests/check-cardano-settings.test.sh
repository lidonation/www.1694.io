#!/bin/sh
# Cluster-free deploy-settings presence and deploy-order regression checks.
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
helper="$root/ci/check-cardano-settings.sh"
key=abcdefghijklmnopqrstuvwxyz0123456789_-
credential="CARDANO_API_PROJECT_ID=$key"
origins='AUTH_ALLOWED_ORIGINS=https://preview.example,http://localhost:3000'
daily='CARDANO_DAILY_LIMIT=20000'
batch='CARDANO_BATCH_DAILY_LIMIT=15000'
hour='CARDANO_QUOTA_RESET_UTC_HOUR=0'
koios='KOIOS_TREASURY_URL=https://preview.koios.example/api/v1'

run() {
  printf '%s\n' "$1" > "$tmp/backend"
  printf '%s\n' "$2" > "$tmp/queue"
  sh "$helper" "$tmp/backend" "$tmp/queue" >"$tmp/out" 2>&1
}
rejects() {
  if run "$2" "$3"; then
    echo "FAIL $1 accepted"; exit 1
  fi
  if grep -F "$key" "$tmp/out" >/dev/null; then
    echo "FAIL credential logged: $1"; exit 1
  fi
}
backend() {
  printf '%s\n%s\n%s\n%s\n%s\n%s' "$1" "$2" "$3" "$4" "$5" "${6-$koios}"
}
queue() {
  printf '%s\n%s\n%s' "$1" "$2" "$3"
}
good_backend=$(backend "$credential" "$origins" "$daily" "$batch" "$hour")
good_queue=$(queue "$daily" "$batch" "$hour")

printf '%s\n' "$good_backend" > "$tmp/backend"
printf '%s\n' "$good_queue" > "$tmp/queue"
if sh "$helper" >"$tmp/out" 2>&1 ||
  sh "$helper" "$tmp/backend" >"$tmp/out" 2>&1 ||
  sh "$helper" "$tmp/missing" "$tmp/queue" >"$tmp/out" 2>&1 ||
  sh "$helper" "$tmp/backend" "$tmp/missing" >"$tmp/out" 2>&1; then
  echo 'FAIL missing file accepted'; exit 1
fi

for content in '' 'OTHER=value' 'CARDANO_API_PROJECT_ID=' 'CARDANO_API_PROJECT_ID=short' "CARDANO_API_PROJECT_ID=\"$key\"" "CARDANO_API_PROJECT_ID=$key bad" "CARDANO_API_PROJECT_ID=$key
CARDANO_API_PROJECT_ID=$key"; do
  rejects 'malformed or duplicate credential' "$(backend "$content" "$origins" "$daily" "$batch" "$hour")" "$good_queue"
done

for content in '' 'AUTH_ALLOWED_ORIGINS=' 'AUTH_ALLOWED_ORIGINS=preview.example' 'AUTH_ALLOWED_ORIGINS=ftp://preview.example' 'AUTH_ALLOWED_ORIGINS=https://preview.example/' 'AUTH_ALLOWED_ORIGINS=https://preview.example/en' 'AUTH_ALLOWED_ORIGINS="https://preview.example"' 'AUTH_ALLOWED_ORIGINS=https://Preview.example' 'AUTH_ALLOWED_ORIGINS=https://preview.example,' 'AUTH_ALLOWED_ORIGINS=https://preview.example
AUTH_ALLOWED_ORIGINS=https://preview.example'; do
  rejects "site origins '$content'" "$(backend "$credential" "$content" "$daily" "$batch" "$hour")" "$good_queue"
done

for content in '' 'CARDANO_DAILY_LIMIT=' 'CARDANO_DAILY_LIMIT=many' 'CARDANO_DAILY_LIMIT="20000"' 'CARDANO_DAILY_LIMIT=80001' 'CARDANO_DAILY_LIMIT=14999' 'CARDANO_DAILY_LIMIT=20000
CARDANO_DAILY_LIMIT=20000'; do
  rejects "daily limit '$content'" "$(backend "$credential" "$origins" "$content" "$batch" "$hour")" "$(queue "$content" "$batch" "$hour")"
done
for content in '' 'CARDANO_BATCH_DAILY_LIMIT=' 'CARDANO_BATCH_DAILY_LIMIT=-1' 'CARDANO_BATCH_DAILY_LIMIT=20001'; do
  rejects "batch limit '$content'" "$(backend "$credential" "$origins" "$daily" "$content" "$hour")" "$(queue "$daily" "$content" "$hour")"
done
for content in '' 'CARDANO_QUOTA_RESET_UTC_HOUR=' 'CARDANO_QUOTA_RESET_UTC_HOUR=24' 'CARDANO_QUOTA_RESET_UTC_HOUR=midnight'; do
  rejects "reset hour '$content'" "$(backend "$credential" "$origins" "$daily" "$batch" "$content")" "$(queue "$daily" "$batch" "$content")"
done

for content in '' 'KOIOS_TREASURY_URL=' 'KOIOS_TREASURY_URL=http://koios.example/api/v1' 'KOIOS_TREASURY_URL=https://user:pass@koios.example' 'KOIOS_TREASURY_URL=https://koios.example/api/v1?x=1' 'KOIOS_TREASURY_URL="https://koios.example"' "$koios
$koios"; do
  rejects "koios treasury '$content'" "$(backend "$credential" "$origins" "$daily" "$batch" "$hour" "$content")" "$good_queue"
done

rejects 'queue without quota settings' "$good_backend" 'OTHER=value'
rejects 'backend without quota settings' "$(backend "$credential" "$origins" '' '' '')" "$good_queue"
rejects 'queue daily limit differing from backend' "$good_backend" "$(queue 'CARDANO_DAILY_LIMIT=19999' "$batch" "$hour")"
rejects 'queue batch limit differing from backend' "$good_backend" "$(queue "$daily" 'CARDANO_BATCH_DAILY_LIMIT=1' "$hour")"
rejects 'queue reset hour differing from backend' "$good_backend" "$(queue "$daily" "$batch" 'CARDANO_QUOTA_RESET_UTC_HOUR=1')"

run "# unrelated setting
OTHER=value
$good_backend" "OTHER=value
$good_queue"
[ ! -s "$tmp/out" ]
closed=$(queue 'CARDANO_DAILY_LIMIT=0' 'CARDANO_BATCH_DAILY_LIMIT=0' "$hour")
run "$(backend "$credential" 'AUTH_ALLOWED_ORIGINS=https://www.example' 'CARDANO_DAILY_LIMIT=0' 'CARDANO_BATCH_DAILY_LIMIT=0' "$hour")" "$closed"
[ ! -s "$tmp/out" ]

awk '
  /^[A-Za-z0-9_.-]+:[[:space:]]*$/ { job=$1; sub(/:$/, "", job) }
  /sh ci\/check-cardano-settings.sh "\$ENV_FILE_BACKEND" "\$ENV_FILE_QUEUE"$/ { guard[job]=NR }
  /sh ci\/select-kube-context.sh/ { selection[job]=NR }
  END {
    n=split("app-preview production", jobs, " ")
    for (i=1;i<=n;i++) {
      j=jobs[i]
      if (!guard[j] || !selection[j] || guard[j]>=selection[j]) {
        print "FAIL deploy settings check missing or ordered incorrectly: " j; exit 1
      }
    }
  }
' "$root/.gitlab-ci.yml"
echo 'check-cardano-settings: all checks passed'
