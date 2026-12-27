#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
: "${CMS_TEST_PG_HOST:?Use an isolated PostgreSQL fixture server}"
: "${CMS_TEST_PG_USER:?Use an isolated fixture administrator}"
port=${CMS_TEST_PG_PORT:-5432}
export PGCONNECT_TIMEOUT=3
export CMS_TEST_PASSWORD=fixture-password-not-for-real-accounts
scratch=$(mktemp -d)
preview_pid= restore_pid= gateway_pid=
cleanup() {
  [ -z "$gateway_pid" ] || kill "$gateway_pid" 2>/dev/null || true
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
# App models and external model views: a fixture app database with every app table,
# the documented column grants, and a stub gateway (docs/specs/cms-app-models.md,
# docs/specs/cms-external-models.md).
admin <<'SQL'
CREATE ROLE cms_verify_app_ro LOGIN PASSWORD 'app-ro-fixture-password';
CREATE DATABASE cms_verify_app;
SQL
node tests/app-models-fixture.mjs | admin -q -d cms_verify_app
# A login that could once read everything must lose the withheld columns.
admin -d cms_verify_app -c 'GRANT SELECT ON note, entity_claims TO cms_verify_app_ro'
node scripts/app-models.mjs grants cms_verify_app_ro | admin -q -d cms_verify_app
# The deploy Job runs the same grants as the database owner.
apply_grants() {
  PGHOST=$CMS_TEST_PG_HOST PGPORT=$port PGDATABASE=cms_verify_app PGUSER=${1:-$CMS_TEST_PG_USER} PGPASSWORD=${2:-${PGPASSWORD:-}} \
    node scripts/app-models.mjs apply cms_verify_app_ro
}
admin -q -d cms_verify_app -c 'REVOKE SELECT ON ALL TABLES IN SCHEMA public FROM cms_verify_app_ro' \
  -c 'GRANT SELECT ON note TO cms_verify_app_ro' -c 'ALTER TABLE note RENAME COLUMN tag TO tag_pending'
# A login that does not own the tables must fail, not report success.
if apply_grants cms_verify_app_ro app-ro-fixture-password >"$scratch/grants.log" 2>&1; then
  echo 'Grants by a login that does not own the tables reported success' >&2
  exit 1
fi
# A column the app has not migrated yet fails the run, but the rest is granted.
if apply_grants >"$scratch/grants.log" 2>&1; then
  echo 'Grants ignored a missing column' >&2
  exit 1
fi
grep -q 'not granted: note\.tag\.' "$scratch/grants.log"
[ "$(admin -d cms_verify_app -Atc "SELECT has_column_privilege('cms_verify_app_ro', 'note', 'id', 'SELECT'), has_column_privilege('cms_verify_app_ro', 'note', 'content', 'SELECT')")" = 't|f' ]
admin -q -d cms_verify_app -c 'ALTER TABLE note RENAME COLUMN tag_pending TO tag'
apply_grants
admin -d cms_verify_app <<'SQL'
REVOKE ALL ON DATABASE cms_verify_app FROM PUBLIC;
GRANT CONNECT ON DATABASE cms_verify_app TO cms_verify_app_ro;
ALTER ROLE cms_verify_app_ro SET default_transaction_read_only = on;
SQL
app_ro="postgresql://cms_verify_app_ro:app-ro-fixture-password@$CMS_TEST_PG_HOST:$port/cms_verify_app"
for statement in "DELETE FROM budget_upstream_source" "SELECT * FROM dreps" "SELECT content FROM note" "SELECT note FROM entity_claims" "SELECT sealed_key FROM ai_provider_connection"; do
  if psql -X "$app_ro" -c "$statement" >"$scratch/app-ro.log" 2>&1; then
    echo "The read-only login ran: $statement" >&2
    exit 1
  fi
done
gateway_port=${CMS_TEST_GATEWAY_PORT:-31028}
node tests/gateway-stub.mjs "$gateway_port" fixture-gateway-key & gateway_pid=$!
export CMS_GATEWAY_URL=http://127.0.0.1:$gateway_port CMS_GATEWAY_PROJECT_ID=fixture-gateway-key
export CMS_EXTERNAL_DB_HOST=$CMS_TEST_PG_HOST CMS_EXTERNAL_DB_PORT=$port CMS_EXTERNAL_DB_NAME=cms_verify_app
export CMS_EXTERNAL_DB_USER=cms_verify_app_ro CMS_EXTERNAL_DB_PASSWORD=app-ro-fixture-password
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
