#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
: "${CMS_TEST_PG_HOST:?Use an isolated PostgreSQL fixture server}"
: "${CMS_TEST_PG_USER:?Use an isolated fixture administrator}"
port=${CMS_TEST_PG_PORT:-5432}
export PGCONNECT_TIMEOUT=3
export CMS_TEST_PASSWORD=fixture-password-not-for-real-accounts
scratch=$(mktemp -d)
preview_pid= restore_pid=
cleanup() {
  [ -z "$preview_pid" ] || kill "$preview_pid" 2>/dev/null || true
  [ -z "$restore_pid" ] || kill "$restore_pid" 2>/dev/null || true
  rm -rf "$scratch"
}
trap cleanup EXIT
trap 'exit 1' INT TERM
admin() { psql -X -v ON_ERROR_STOP=1 -h "$CMS_TEST_PG_HOST" -p "$port" -U "$CMS_TEST_PG_USER" -d postgres "$@"; }
# Fail rather than replacing any existing fixture roles or databases.
admin <<'SQL'
CREATE ROLE cms_verify_preview LOGIN PASSWORD 'preview-fixture-password';
CREATE ROLE cms_verify_restore LOGIN PASSWORD 'restore-fixture-password';
CREATE DATABASE cms_verify_preview OWNER cms_verify_preview;
CREATE DATABASE cms_verify_restore OWNER cms_verify_restore;
REVOKE CONNECT ON DATABASE cms_verify_preview FROM PUBLIC;
REVOKE CONNECT ON DATABASE cms_verify_restore FROM PUBLIC;
SQL
preview="postgresql://cms_verify_preview:preview-fixture-password@$CMS_TEST_PG_HOST:$port/cms_verify_preview"
restore="postgresql://cms_verify_restore:restore-fixture-password@$CMS_TEST_PG_HOST:$port/cms_verify_restore"
if psql -X "postgresql://cms_verify_preview:preview-fixture-password@$CMS_TEST_PG_HOST:$port/cms_verify_restore" -c 'SELECT 1' >"$scratch/cross-db.log" 2>&1; then
  echo 'Preview credentials could connect to the restore database' >&2
  exit 1
fi
grep -q 'permission denied for database' "$scratch/cross-db.log"
export CMS_DATABASE_URL=$preview CMS_ENVIRONMENT=preview PAYLOAD_SECRET=local-isolated-test-secret-without-production-use
export RUNTIME_CONFIG_NETWORK=preview RUNTIME_CONFIG_READ_TOKEN=fixture-runtime-read-token-not-for-real-use
preview_port=${CMS_TEST_PREVIEW_PORT:-31026}
restore_port=${CMS_TEST_RESTORE_PORT:-31027}
export CMS_TEST_URL=http://127.0.0.1:$preview_port CMS_TEST_SLUG_FILE="$scratch/published-slug"
./node_modules/.bin/payload migrate
./node_modules/.bin/payload migrate
node ./node_modules/next/dist/bin/next start -H 127.0.0.1 -p "$preview_port" >"$scratch/preview.log" 2>&1 & preview_pid=$!
ready() {
  for attempt in $(seq 1 30); do
    if curl -fsS --max-time 2 "$1/health/ready" >/dev/null; then return; fi
    sleep 1
  done
  cat "$2" >&2
  return 1
}
ready "$CMS_TEST_URL" "$scratch/preview.log"
CMS_TEST_EMPTY=1 npm test
printf '%s\n' "$CMS_TEST_PASSWORD" | ./node_modules/.bin/tsx src/account.ts grant approver@example.test operator
for role in editor publisher operator; do
  printf '%s\n' "$CMS_TEST_PASSWORD" | ./node_modules/.bin/tsx src/account.ts grant "$role@example.test" "$role"
done
npm test
# Runtime settings history is append-only, including against TRUNCATE.
if psql -X "$preview" -c 'TRUNCATE runtime_config_revisions' >"$scratch/truncate.log" 2>&1; then
  echo 'runtime_config_revisions accepted TRUNCATE' >&2
  exit 1
fi
grep -q 'append-only' "$scratch/truncate.log"
pg_dump --format=custom --file="$scratch/preview.dump" "$preview"
pg_restore --exit-on-error --no-owner --no-acl --dbname="$restore" "$scratch/preview.dump"
# Replace all copied credentials before exposing the restored service.
export CMS_DATABASE_URL=$restore CMS_ENVIRONMENT=restore PAYLOAD_SECRET=separate-restore-test-secret-without-production-use
export CMS_RESTORE_PASSWORD=restore-only-fixture-password
for role in editor publisher operator; do
  printf '%s\n' "$CMS_RESTORE_PASSWORD" | ./node_modules/.bin/tsx src/account.ts grant "$role@example.test" "$role"
done
node ./node_modules/next/dist/bin/next start -H 127.0.0.1 -p "$restore_port" >"$scratch/restore.log" 2>&1 & restore_pid=$!
export CMS_TEST_RESTORE_URL=http://127.0.0.1:$restore_port
ready "$CMS_TEST_RESTORE_URL" "$scratch/restore.log"
node tests/restore.mjs

# Break database access without changing liveness, then prove readiness recovers.
admin -c 'ALTER DATABASE cms_verify_preview WITH ALLOW_CONNECTIONS false' \
  -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'cms_verify_preview'" >/dev/null
curl -fsS "$CMS_TEST_URL/health/live" >/dev/null
status=$(curl --max-time 10 -sS -o /dev/null -w '%{http_code}' "$CMS_TEST_URL/health/ready")
admin -c 'ALTER DATABASE cms_verify_preview WITH ALLOW_CONNECTIONS true' >/dev/null
test "$status" = 503
ready "$CMS_TEST_URL" "$scratch/preview.log"
echo 'Backup, restored content and settings history, environment isolation and health passed'
