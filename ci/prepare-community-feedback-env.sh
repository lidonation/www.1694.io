#!/bin/sh
# Only the deployment job writes the bot token into the backend Helm input.
set +xv
set -eu

if [ "$#" -ne 1 ]; then
  echo 'ERROR: a feedback env output path is required.' >&2
  exit 1
fi

mode=${COMMUNITY_FEEDBACK_ENABLED:-false}
case "$mode" in
  true)
    case "${CI_PROJECT_PATH:-}:${CI_COMMIT_REF_PROTECTED:-}:${CI_ENVIRONMENT_NAME:-}" in
      voltaire/www.1694.io:true:preview|voltaire/www.1694.io:true:production) ;;
      *) echo 'ERROR: feedback requires a protected 1694.io deployment.' >&2; exit 1 ;;
    esac
    case "${COMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID:-}" in
      ''|0*|*[!0-9]*) echo 'ERROR: invalid or missing feedback bot author ID.' >&2; exit 1 ;;
    esac
    # The backend requires a positive JavaScript safe integer.
    if [ "${#COMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID}" -gt 16 ] ||
       [ "$COMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID" -gt 9007199254740991 ]; then
      echo 'ERROR: feedback bot author ID exceeds the safe integer range.' >&2
      exit 1
    fi
    # GitLab routable tokens contain periods. Keep the value safe for one env-file line.
    case "${COMMUNITY_FEEDBACK_GITLAB_TOKEN:-}" in
      '') echo 'ERROR: missing feedback bot token.' >&2; exit 1 ;;
      *[!a-zA-Z0-9_.-]*) echo 'ERROR: feedback bot token contains unsupported characters.' >&2; exit 1 ;;
    esac
    # Reports stay paused without Turnstile, so a missing pair is not an error.
    if [ -z "${COMMUNITY_FEEDBACK_TURNSTILE_SITE_KEY:-}${COMMUNITY_FEEDBACK_TURNSTILE_SECRET:-}" ]; then
      echo 'WARNING: Turnstile is not configured; reports stay paused.' >&2
    else
      for value in "${COMMUNITY_FEEDBACK_TURNSTILE_SITE_KEY:-}" "${COMMUNITY_FEEDBACK_TURNSTILE_SECRET:-}"; do
        case "$value" in
          ''|*[!a-zA-Z0-9_-]*) echo 'ERROR: invalid or incomplete Turnstile keys.' >&2; exit 1 ;;
        esac
      done
    fi
    ;;
  false) ;;
  *) echo 'ERROR: COMMUNITY_FEEDBACK_ENABLED must be true or false.' >&2; exit 1 ;;
esac

umask 077
output=$(mktemp "$1.XXXXXX")
trap 'rm -f "$output"' EXIT
{
  printf 'COMMUNITY_FEEDBACK_ENABLED=%s\n' "$mode"
  if [ "$mode" = true ]; then
    printf '%s\n' \
      "COMMUNITY_FEEDBACK_GITLAB_PROJECT=$CI_PROJECT_PATH" \
      "COMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID=$COMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID" \
      "COMMUNITY_FEEDBACK_GITLAB_TOKEN=$COMMUNITY_FEEDBACK_GITLAB_TOKEN"
    if [ -n "${COMMUNITY_FEEDBACK_TURNSTILE_SECRET:-}" ]; then
      printf '%s\n' \
        "COMMUNITY_FEEDBACK_TURNSTILE_SITE_KEY=$COMMUNITY_FEEDBACK_TURNSTILE_SITE_KEY" \
        "COMMUNITY_FEEDBACK_TURNSTILE_SECRET=$COMMUNITY_FEEDBACK_TURNSTILE_SECRET"
    fi
  fi
} > "$output"
mv "$output" "$1"
