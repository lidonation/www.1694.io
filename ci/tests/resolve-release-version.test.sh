#!/bin/sh
# Offline checks against a local repository shaped like main after a release:
# the tag sits on the release commit, one after the commit the pipeline built.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
helper="$here/../resolve-release-version.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null

repo="$tmp/origin"
git init -q "$repo"
git -C "$repo" config uploadpack.allowFilter true
commit() {
  git -C "$repo" -c user.name=t -c user.email=t@example.test commit -q --allow-empty -m "$1"
  git -C "$repo" rev-parse HEAD
}
first=$(commit 'feat: first')
released=$(commit 'chore(release): 2.54.0')
git -C "$repo" tag v2.54.0
second=$(commit 'fix: second')
commit 'chore(release): 2.54.1' > /dev/null
git -C "$repo" tag v2.54.1
unreleased=$(commit 'docs: no release')

resolve() {
  CI_REPOSITORY_URL="file://$1" CI_COMMIT_SHA=$2 sh "$helper" "$3"
}
expect() {
  [ "$2" = "$3" ] || { echo "FAIL $1: expected $3, got $2"; exit 1; }
}
# package.json still names the previous release in the first two pipelines.
expect 'built commit takes the release made from it' "$(resolve "$repo" "$second" 2.54.0)" v2.54.1
expect 'an older pipeline keeps its own release' "$(resolve "$repo" "$first" 2.53.0)" v2.54.0
expect 'the release commit itself' "$(resolve "$repo" "$released" 2.54.0)" v2.54.0
expect 'a commit without a release' "$(resolve "$repo" "$unreleased" 2.54.1)" v2.54.1
expect 'an unreachable remote' "$(resolve "$tmp/missing" "$first" 2.53.0 2>/dev/null)" v2.53.0
echo 'resolve-release-version: all checks passed'
