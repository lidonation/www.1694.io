#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R chart "$work/chart"
output="$work/chart/community_feedback_env"
render() {
  helm template fixture "$work/chart" \
    --set ipfs.clusterApiUrl=http://ipfs:9094,ipfs.clusterApiUser=fixture,ipfs.clusterApiPassword=fixture,ipfs.gatewayUrl=http://ipfs:8080 > "$work/rendered"
}
rm -f "$output"
render
if grep -q 'www-1694-community-feedback-secrets' "$work/rendered"; then
  echo 'Missing feedback input must not import a stale Secret.' >&2
  exit 1
fi
unset COMMUNITY_FEEDBACK_ENABLED COMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID COMMUNITY_FEEDBACK_GITLAB_TOKEN
sh ci/prepare-community-feedback-env.sh "$output"
printf 'COMMUNITY_FEEDBACK_ENABLED=false\n' > "$work/expected"
cmp "$work/expected" "$output"

export CI_PROJECT_PATH=voltaire/www.1694.io CI_COMMIT_REF_PROTECTED=true
export COMMUNITY_FEEDBACK_ENABLED=true
export COMMUNITY_FEEDBACK_TURNSTILE_SITE_KEY=0x4fixture-site COMMUNITY_FEEDBACK_TURNSTILE_SECRET=0x4fixture_secret
for CI_ENVIRONMENT_NAME in preview production; do
  export CI_ENVIRONMENT_NAME
  case "$CI_ENVIRONMENT_NAME" in
    preview)
      COMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID=419
      COMMUNITY_FEEDBACK_GITLAB_TOKEN='glpat-fixture_payload.01.fixture-checksum'
      ;;
    production)
      COMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID=420
      COMMUNITY_FEEDBACK_GITLAB_TOKEN='glpat-fixture-legacy'
      ;;
  esac
  export COMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID COMMUNITY_FEEDBACK_GITLAB_TOKEN
  chmod 644 "$output"
  sh -xv ci/prepare-community-feedback-env.sh "$output" > "$work/log" 2>&1
  if grep -Fq -e "$COMMUNITY_FEEDBACK_GITLAB_TOKEN" -e "$COMMUNITY_FEEDBACK_TURNSTILE_SECRET" "$work/log"; then
    echo 'A secret appeared in the deploy trace.' >&2
    exit 1
  fi
  [ "$(stat -c '%a' "$output")" = 600 ]
  printf 'COMMUNITY_FEEDBACK_ENABLED=true\nCOMMUNITY_FEEDBACK_GITLAB_PROJECT=voltaire/www.1694.io\nCOMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID=%s\nCOMMUNITY_FEEDBACK_GITLAB_TOKEN=%s\nCOMMUNITY_FEEDBACK_TURNSTILE_SITE_KEY=0x4fixture-site\nCOMMUNITY_FEEDBACK_TURNSTILE_SECRET=0x4fixture_secret\n' \
    "$COMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID" "$COMMUNITY_FEEDBACK_GITLAB_TOKEN" > "$work/expected"
  cmp "$work/expected" "$output"
  render
  for key in COMMUNITY_FEEDBACK_ENABLED COMMUNITY_FEEDBACK_GITLAB_PROJECT COMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID COMMUNITY_FEEDBACK_GITLAB_TOKEN COMMUNITY_FEEDBACK_TURNSTILE_SITE_KEY COMMUNITY_FEEDBACK_TURNSTILE_SECRET; do
    value=$(sed -n "s/^$key=//p" "$work/expected" | tr -d '\n' | base64 | tr -d '\n')
    [ "$(grep -Fxc "  $key: \"$value\"" "$work/rendered")" = 1 ]
  done
  grep -F "checksum/community-feedback:" "$work/rendered" > "$work/checksum-$CI_ENVIRONMENT_NAME"
  [ "$(grep -Fc 'name: "www-1694-community-feedback-secrets"' "$work/rendered")" = 4 ]
  awk '
    /^---/ { backend=api=0 }
    /^# Source: www-1694\/templates\/deployment.backend.yaml$/ { backend=1 }
    /^      containers:/ { api=backend }
    /^                name: "www-1694-community-feedback-secrets"/ {
      if (!api) exit 1
      refs++
      if (getline && /optional: true/) exit 1
    }
    END { if (refs != 1) exit 1 }
  ' "$work/rendered"
  # The queue sends feedback mail (#812): its app container gets the switch and the project,
  # never the bot token or the Turnstile keys.
  awk '
    /^---/ { queue=app=0 }
    /^# Source: www-1694\/templates\/deployment.queue.yaml$/ { queue=1 }
    /^      containers:/ { app=queue }
    queue && !app && /community-feedback-secrets|COMMUNITY_FEEDBACK_/ { exit 1 }
    app && /COMMUNITY_FEEDBACK_|community-feedback-secrets/ { sub(/^ */, ""); print }
  ' "$work/rendered" > "$work/queue"
  printf '%s\n' '- name: COMMUNITY_FEEDBACK_ENABLED' 'name: "www-1694-community-feedback-secrets"' 'key: COMMUNITY_FEEDBACK_ENABLED' \
    '- name: COMMUNITY_FEEDBACK_GITLAB_PROJECT' 'name: "www-1694-community-feedback-secrets"' 'key: COMMUNITY_FEEDBACK_GITLAB_PROJECT' > "$work/queue-expected"
  cmp "$work/queue-expected" "$work/queue"
done

if cmp -s "$work/checksum-preview" "$work/checksum-production"; then
  echo 'Changing feedback credentials must trigger an API and queue rollout.' >&2
  exit 1
fi
[ "$(wc -l < "$work/checksum-production")" = 2 ]

for fail_case in unprotected missing-token token-whitespace token-newline token-equals invalid-author unsafe-author unexpected-env half-turnstile turnstile-newline; do
  if (
    case "$fail_case" in
      unprotected) export CI_COMMIT_REF_PROTECTED=false ;;
      missing-token) unset COMMUNITY_FEEDBACK_GITLAB_TOKEN ;;
      token-whitespace) export COMMUNITY_FEEDBACK_GITLAB_TOKEN='fixture token' ;;
      token-newline) export COMMUNITY_FEEDBACK_GITLAB_TOKEN="$(printf 'fixture\nTOKEN=extra')" ;;
      token-equals) export COMMUNITY_FEEDBACK_GITLAB_TOKEN='fixture=value' ;;
      invalid-author) export COMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID=0 ;;
      unsafe-author) export COMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID=9007199254740992 ;;
      unexpected-env) export CI_ENVIRONMENT_NAME=review ;;
      half-turnstile) unset COMMUNITY_FEEDBACK_TURNSTILE_SECRET ;;
      turnstile-newline) export COMMUNITY_FEEDBACK_TURNSTILE_SECRET="$(printf 'fixture\nTOKEN=extra')" ;;
    esac
    sh ci/prepare-community-feedback-env.sh "$output"
  ) > "$work/log" 2>&1; then
    echo "Expected deployment to reject $fail_case" >&2
    exit 1
  fi
  cmp "$work/expected" "$output"
done

(
  unset COMMUNITY_FEEDBACK_TURNSTILE_SITE_KEY COMMUNITY_FEEDBACK_TURNSTILE_SECRET
  sh ci/prepare-community-feedback-env.sh "$output" 2> "$work/log"
)
grep -Fq 'reports stay paused' "$work/log"
if grep -q TURNSTILE "$output"; then
  echo 'Unset Turnstile keys must not be written.' >&2
  exit 1
fi

[ "$(grep -Fc 'sh ci/prepare-community-feedback-env.sh ./chart/community_feedback_env' .gitlab-ci.yml)" = 2 ]
printf '%s\n' 'Community feedback deployment input checks passed.'
