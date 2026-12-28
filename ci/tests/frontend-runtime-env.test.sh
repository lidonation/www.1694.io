#!/bin/sh
# Frontend runtime configuration comes from the generated frontend and global
# Secrets and the chart-owned frontend and analytics ConfigMaps, all via envFrom.

set -u

here=$(cd "$(dirname "$0")" && pwd)
root="$here/../.."
chart_src="$root/chart"
ci_file="$root/.gitlab-ci.yml"
helm=${HELM:-helm}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM

failures=0
count=0

pass() { count=$((count + 1)); }
fail() {
  count=$((count + 1))
  failures=$((failures + 1))
  echo "FAIL $1"
}

expect_absent() {
  if grep -Eq -- "$2" "$1"; then fail "$3"; else pass; fi
}

cp -R "$chart_src" "$tmp/chart"
printf 'APP_URL=https://example.test\n' > "$tmp/chart/backend_env"
printf 'QUEUE_NAME=jobs\n' > "$tmp/chart/queue_env"
printf 'DATABASE_URL=postgres://u:p@db:5432/x\n' > "$tmp/chart/global_env"

render() {
  printf "NEXT_PUBLIC_BASE_URL_API=https://api.example.test\nNEXT_PUBLIC_IPFS_GATEWAY=%s\nUNRELATED_SETTING=%s\nNEXT_PUBLIC_FATHOM_ENVIRONMENT_ID=%s\n" "${3:-https://ipfs.example.test}" "${2:-'keep quotes'}" "$1" > "$tmp/chart/frontend_env"
  "$helm" template www-1694 "$tmp/chart" \
    --set-string ipfs.clusterApiUrl=http://ipfs.test:9094 \
    --set-string ipfs.clusterApiUser=tester \
    --set-string ipfs.clusterApiPassword=test-password \
    --set-string ipfs.gatewayUrl=https://ipfs.test \
    --set analytics.treasuryDRepTurnoutEnabled=false
}

fathom_checksum() {
  awk '/^# Source: www-1694\/templates\/deployment.frontend.yaml$/{p=1; next} /^---$/{p=0} p && /^        checksum\/frontend-public-env: /{print $2}' "$1"
}

for value in ABCDEFGH "'ABCDEFGH'" '"ABCDEFGH"'; do
  render "$value" > "$tmp/rendered" || exit 1
  if grep -Fq 'NEXT_PUBLIC_FATHOM_ENVIRONMENT_ID: QUJDREVGR0g=' "$tmp/rendered"; then
    pass
  else
    fail "Fathom site ID is not normalized: $value"
  fi
  checksum=$(fathom_checksum "$tmp/rendered")
  if [ -n "$checksum" ] && [ "$checksum" = "${original_checksum:-$checksum}" ]; then
    pass
  else
    fail "equivalent Fathom IDs must have the same rollout checksum"
  fi
  original_checksum=$checksum
done

if grep -Fq "UNRELATED_SETTING: $(printf "'keep quotes'" | base64)" "$tmp/rendered"; then
  pass
else
  fail "unrelated frontend env values must be preserved verbatim"
fi

render ABCDEFGH 'different value' > "$tmp/unrelated" || exit 1
if [ "$(fathom_checksum "$tmp/unrelated")" = "$original_checksum" ]; then
  pass
else
  fail "unrelated frontend env changes must not affect the Fathom checksum"
fi

render IJKLMNOP > "$tmp/changed" || exit 1
changed_checksum=$(fathom_checksum "$tmp/changed")
if [ -n "$changed_checksum" ] && [ "$changed_checksum" != "$original_checksum" ]; then
  pass
else
  fail "changing the Fathom site ID must trigger a rollout"
fi

# Any public setting, not only the Fathom ID, must roll the pods (#735).
render ABCDEFGH "'keep quotes'" https://gateway.example.test > "$tmp/gateway" || exit 1
gateway_checksum=$(fathom_checksum "$tmp/gateway")
if [ -n "$gateway_checksum" ] && [ "$gateway_checksum" != "$original_checksum" ]; then
  pass
else
  fail "changing NEXT_PUBLIC_IPFS_GATEWAY must trigger a rollout"
fi

awk '/^# Source: www-1694\/templates\/deployment.frontend.yaml$/{p=1; next} /^---$/{if(p) exit} p' \
  "$tmp/rendered" > "$tmp/frontend-deployment"

if grep -q '^ *envFrom:$' "$tmp/frontend-deployment"; then pass; else fail "frontend Deployment lacks envFrom"; fi
if grep -q 'name: "www-1694-frontend-secrets"' "$tmp/frontend-deployment"; then pass; else fail "frontend Secret is not loaded"; fi

expect_absent "$tmp/frontend-deployment" '^[[:space:]]*env:' "frontend Deployment must not use explicit env"

# Deploy jobs must not pass ad-hoc frontend secrets through Helm, and the chart
# must not retain an unused values block for them.
expect_absent "$ci_file" '--set(-string)? secrets\.' "CI passes an ad-hoc frontend secret through Helm"
expect_absent "$chart_src/values.yaml" '^secrets:' "chart values retain an unused secrets block"

# No source file may reach directly into a browser-visible Google credential;
# runtime public configuration belongs in the frontend env file.
if git -C "$root" grep -Il -E 'process\.env\.NEXT_PUBLIC_.*GOOGLE' -- \
  frontend backend queue-backend >/dev/null 2>&1; then
  fail "application source reads a public Google credential"
else
  pass
fi

# The ADA Handle API switch is turned off by a redeploy (runbook #753). A Secret
# update alone never restarts running pods, so its keys must roll the backend
# and the queue, which refreshes DRep handles (#814).
handle_checksum() {
  printf "$1\n" > "$tmp/chart/backend_env"
  render ABCDEFGH > "$tmp/backend" || exit 1
  awk '/^# Source: www-1694\/templates\/deployment.'"$2"'.yaml$/{p=1; next} /^---$/{p=0} p && /^        checksum\/ada-handle-env: /{print $2}' "$tmp/backend"
}
for app in backend queue; do
  handles_on=$(handle_checksum 'APP_URL=https://example.test\nADA_HANDLE_ENABLED=true' "$app")
  handles_off=$(handle_checksum 'APP_URL=https://example.test\nADA_HANDLE_ENABLED=false' "$app")
  handles_other=$(handle_checksum 'APP_URL=https://other.test\nADA_HANDLE_ENABLED=true' "$app")
  if [ -n "$handles_on" ] && [ "$handles_on" != "$handles_off" ]; then
    pass
  else
    fail "changing ADA_HANDLE_ENABLED must roll the $app pods"
  fi
  if [ "$handles_on" = "$handles_other" ]; then
    pass
  else
    fail "unrelated backend env changes must not affect the $app ADA Handle checksum"
  fi
done
printf 'APP_URL=https://example.test\n' > "$tmp/chart/backend_env"

# Agent tools (#847): off unless a deployment turns them on, and a missing trial
# token leaves its key out instead of rendering an empty value.
frontend_settings() {
  "$helm" template www-1694 "$tmp/chart" \
    --set-string ipfs.clusterApiUrl=http://ipfs.test:9094 \
    --set-string ipfs.clusterApiUser=tester \
    --set-string ipfs.clusterApiPassword=test-password \
    --set-string ipfs.gatewayUrl=https://ipfs.test \
    --show-only templates/configmap.frontend.yaml \
    --show-only templates/deployment.frontend.yaml "$@"
}
trial_token='A3fixture+token/with=chars=='
for values in values.yaml values.prod.yaml; do
  frontend_settings -f "$tmp/chart/$values" --set-string frontend.webmcpOriginTrialToken= > "$tmp/agent-off" || exit 1
  if grep -Fxq '  AGENT_TOOLS_ENABLED: "false"' "$tmp/agent-off"; then pass; else fail "agent tools must be off in $values"; fi
  expect_absent "$tmp/agent-off" 'WEBMCP_ORIGIN_TRIAL_TOKEN' "a missing trial token must not render ($values)"
done
frontend_settings --set frontend.agentToolsEnabled=true --set-string frontend.webmcpOriginTrialToken="$trial_token" > "$tmp/agent-on" || exit 1
if grep -Fxq '  AGENT_TOOLS_ENABLED: "true"' "$tmp/agent-on"; then pass; else fail "the agent tools baseline does not reach the frontend"; fi
if grep -Fxq "  WEBMCP_ORIGIN_TRIAL_TOKEN: \"$trial_token\"" "$tmp/agent-on"; then pass; else fail "the trial token does not reach the frontend"; fi
if grep -q 'name: "www-1694-frontend-settings"' "$tmp/frontend-deployment"; then pass; else fail "frontend settings are not loaded"; fi
settings_checksum() { sed -n 's/^ *checksum\/frontend-settings: //p' "$1"; }
if [ "$(settings_checksum "$tmp/agent-on")" != "$(settings_checksum "$tmp/agent-off")" ]; then
  pass
else
  fail "changing the agent tools settings must roll the frontend pods"
fi

# Both deploy jobs pass the token; only Preview turns the setting on.
if [ "$(grep -Fc -- '--set-string frontend.webmcpOriginTrialToken="${WEBMCP_ORIGIN_TRIAL_TOKEN:-}"' "$ci_file")" = 2 ]; then
  pass
else
  fail "both deploy jobs must pass the trial token"
fi
if [ "$(grep -F 'frontend.agentToolsEnabled' "$ci_file" | tr -d ' ')" = '--setfrontend.agentToolsEnabled="${PREVIEW_AGENT_TOOLS_ENABLED:-true}"\' ] &&
  awk '/^app-preview:/{p=1} /^production:/{p=0} p' "$ci_file" | grep -q 'frontend.agentToolsEnabled'; then
  pass
else
  fail "only the Preview job may turn agent tools on"
fi

# The footer names the deployed release and build. A new deploy rolls the pods,
# and a render without them leaves the keys out instead of empty.
expect_absent "$tmp/agent-on" 'NEXT_PUBLIC_(RELEASE_VERSION|BUILD_NUMBER)' "an unset release must not render"
for build in 45999 46000; do
  frontend_settings --set-string frontend.releaseVersion=v2.55.0 --set-string frontend.buildNumber=$build > "$tmp/release-$build" || exit 1
  if grep -Fxq '  NEXT_PUBLIC_RELEASE_VERSION: "v2.55.0"' "$tmp/release-$build" &&
    grep -Fxq "  NEXT_PUBLIC_BUILD_NUMBER: \"$build\"" "$tmp/release-$build"; then
    pass
  else
    fail "the release and build do not reach the frontend"
  fi
done
if [ "$(settings_checksum "$tmp/release-45999")" != "$(settings_checksum "$tmp/release-46000")" ]; then
  pass
else
  fail "a new build must roll the frontend pods"
fi
for job in app-preview production; do
  if awk -v job="$job" '$0 == job ":" {p=1; next} p && /^[^ #]/ {exit} p' "$ci_file" > "$tmp/job" &&
    grep -Fq 'RELEASE_VERSION=$(sh ci/resolve-release-version.sh "$APP_VERSION")' "$tmp/job" &&
    grep -Fq -- '--set-string frontend.releaseVersion="$RELEASE_VERSION"' "$tmp/job" &&
    grep -Fq -- '--set-string frontend.buildNumber="$CI_PIPELINE_ID"' "$tmp/job"; then
    pass
  else
    fail "$job must pass the release and build"
  fi
done
if awk '/^build_frontend:/{p=1} /^build_payload:/{p=0} p' "$ci_file" | grep '^ *for key in ' | grep NEXT_PUBLIC_RELEASE_VERSION | grep -q NEXT_PUBLIC_BUILD_NUMBER; then
  pass
else
  fail "the image build must carry the release and build placeholders"
fi

echo "frontend-runtime-env: $count checks, $failures failed ($("$helm" version --short 2>/dev/null))"
[ "$failures" -eq 0 ]
