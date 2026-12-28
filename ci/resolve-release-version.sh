#!/bin/sh
# Usage: resolve-release-version.sh <package.json version>
# Prints the release a deploy job is shipping, such as v2.54.0, for the footer.
# semantic-release tags the commit after the one a main pipeline builds, so
# package.json in that pipeline still names the release before it. A commit
# that made no release (dev, or main without a releasable change) uses the
# package version. So does a failed lookup: a label must never stop a deploy.
set -u
_fallback=v${1:?package version required}
_repo=$(mktemp -d)
trap 'rm -rf "$_repo"' EXIT HUP INT TERM

# A separate repository: a filtered fetch would turn the runner's reused
# checkout into a partial clone. Depth 2 is each tag's commit and its parent.
if git init -q --bare "$_repo" &&
  git -C "$_repo" remote add origin "${CI_REPOSITORY_URL:-}" &&
  timeout 60 git -C "$_repo" fetch -q --depth=2 --filter=tree:0 --no-tags origin '+refs/tags/v*:refs/tags/v*' 2>/dev/null; then
  _tag=$(git -C "$_repo" for-each-ref --format='%(refname:strip=2) %(objectname) %(parent)' 'refs/tags/v*' |
    awk -v sha="$CI_COMMIT_SHA" '$2 == sha { own = $1 } $3 == sha { next_release = $1 } END { print own ? own : next_release }')
else
  echo "Release tags could not be read; using $_fallback" >&2
  _tag=
fi
printf '%s\n' "${_tag:-$_fallback}"
