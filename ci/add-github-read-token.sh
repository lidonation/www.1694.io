#!/bin/sh
# Put the read-only GitHub token (#888) in the queue's env file, and in no other.
# Only the github-activity job needs it, so a deploy goes on without it.
set +xv
set -eu
if [ "$#" -ne 1 ] || [ ! -w "$1" ]; then
  echo 'ERROR: a writable queue env file is required.' >&2
  exit 1
fi

token=${GITHUB_PUBLIC_READ_TOKEN:-}
case "$token" in
  '') echo 'WARNING: GITHUB_PUBLIC_READ_TOKEN is not set; GitHub activity will not be read.' >&2; exit 0 ;;
  *[!a-zA-Z0-9_]*) echo 'ERROR: GITHUB_PUBLIC_READ_TOKEN contains unsupported characters.' >&2; exit 1 ;;
esac

umask 077
output=$(mktemp "$1.XXXXXX")
trap 'rm -f "$output"' EXIT
# awk also ends a last line that has no newline.
awk '!/^GITHUB_PUBLIC_READ_TOKEN=/' "$1" > "$output"
printf 'GITHUB_PUBLIC_READ_TOKEN=%s\n' "$token" >> "$output"
mv "$output" "$1"
