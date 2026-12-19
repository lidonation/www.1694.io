#!/bin/sh
# Cluster-free checks: a service that did not rebuild keeps its live image tag.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
mkdir "$tmp/bin"
# Ready ReplicaSets, oldest first, as `<owner> <image>` lines.
cat > "$tmp/bin/kubectl" <<'STUB'
#!/bin/sh
printf '%s\n' "$*" >> "$CALLS"
[ "${KUBECTL_FAIL:-0}" = 0 ] || exit 1
cat "$READY_RS"
STUB
chmod +x "$tmp/bin/kubectl"
export PATH="$tmp/bin:$PATH" CALLS="$tmp/calls" READY_RS="$tmp/rs"
helper="$root/ci/resolve-service-tags.sh"
repo=registry.example/voltaire/www.1694.io

cat > "$READY_RS" <<EOF
www-1694-frontend $repo/1694.io-frontend:2.30.0-100
www-1694-backend $repo/1694.io-backend:2.31.0-200
www-1694-frontend $repo/1694.io-frontend:2.31.0-150
www-1694-queue-backend $repo/1694.io-queue-backend:2.31.0-200
EOF

resolve() {
  env -u FRONTEND_IMAGE_TAG -u BACKEND_IMAGE_TAG -u QUEUE_IMAGE_TAG "$@" sh -c '
    . "$0" voltaire-preview
    printf "%s %s %s\n" "$FRONTEND_IMAGE_TAG" "$BACKEND_IMAGE_TAG" "$QUEUE_IMAGE_TAG"
  ' "$helper"
}

out=$(resolve CI_APPLICATION_TAG=2.32.0-300 BACKEND_IMAGE_TAG=2.32.0-300)
[ "$out" = '2.31.0-150 2.32.0-300 2.31.0-200' ] || { echo "FAIL unbuilt services did not keep live tags: $out"; exit 1; }

: > "$CALLS"
out=$(resolve CI_APPLICATION_TAG=2.32.0-300 FRONTEND_IMAGE_TAG=a BACKEND_IMAGE_TAG=b QUEUE_IMAGE_TAG=c)
[ "$out" = 'a b c' ] || { echo "FAIL built tags were replaced: $out"; exit 1; }
[ ! -s "$CALLS" ] || { echo 'FAIL cluster queried although every service rebuilt'; exit 1; }

: > "$READY_RS"
out=$(resolve CI_APPLICATION_TAG=2.32.0-300)
[ "$out" = '2.32.0-300 2.32.0-300 2.32.0-300' ] || { echo "FAIL first install did not use pipeline tag: $out"; exit 1; }

out=$(resolve CI_APPLICATION_TAG=2.32.0-300 KUBECTL_FAIL=1)
[ "$out" = '2.32.0-300 2.32.0-300 2.32.0-300' ] || { echo "FAIL unreadable cluster did not use pipeline tag: $out"; exit 1; }

if grep -Eq '^ *export (FRONTEND|BACKEND|QUEUE)_IMAGE_TAG=' "$root/.gitlab-ci.yml"; then
  echo 'FAIL global before_script still pins every service to this pipeline'; exit 1
fi
for job in app-preview production; do
  awk -v job="$job" '
    $0 == job ":" { inside=1; next }
    inside && /^[^ #]/ { exit }
    inside && /resolve-service-tags\.sh/ { found=NR }
    inside && /helm upgrade/ { helm=NR }
    END { exit !(found && helm && found < helm) }
  ' "$root/.gitlab-ci.yml" || { echo "FAIL $job does not resolve service tags before helm"; exit 1; }
done
echo 'resolve-service-tags: all checks passed'
