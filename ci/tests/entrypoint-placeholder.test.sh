#!/bin/sh
# Tests for frontend/scripts/entrypoint.sh (#228).
#
# The Government Tool links ship the variable name instead of the URL in
# server-rendered markup because the entrypoint only replaces a placeholder
# that fills the whole quoted string ("KEY"), and never the same token with
# a path after it ("KEY/register_drep").
#
# Usage: sh ci/tests/entrypoint-placeholder.test.sh
#
# Each case builds a small fake .next tree holding both placeholder shapes,
# runs the entrypoint against it under each shell named in TEST_SHELLS
# (default sh plus bash and dash when installed), and checks the substituted
# files. APP_ROOT points the entrypoint at the fake tree so the real
# /app/.next is never touched. Only dummy values are used.

set -u

here=$(cd "$(dirname "$0")" && pwd)
script="$here/../../frontend/scripts/entrypoint.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM

failures=0
count=0

if [ -z "${TEST_SHELLS:-}" ]; then
  TEST_SHELLS='sh'
  for s in bash dash; do
    if command -v "$s" >/dev/null 2>&1; then TEST_SHELLS="$TEST_SHELLS $s"; fi
  done
fi

# Fake .next tree holding both placeholder shapes: the bare
# "__TOKEN__" (as in a bare href={process.env.NEXT_PUBLIC_*}) and the concatenated
# "__TOKEN__/path" (as in a concatenated base URL), plus the legacy
# quoted "KEY" form from images built before the template switch.
setup_tree() {
  rm -rf "$tmp/tree"
  mkdir -p "$tmp/tree"
  printf 'href="__NEXT_PUBLIC_GOVTOOL_URL__" href="__NEXT_PUBLIC_GOVTOOL_URL__/register_drep" href="NEXT_PUBLIC_GOVTOOL_URL" api="__NEXT_PUBLIC_API_URL__"\n' > "$tmp/tree/page.html"
}

# Runs the entrypoint with two populated variables. Pass EMPTY=1 to also
# export one empty variable, which must fail the run. Prints the exit code.
run_entrypoint() {
  shell=$1
  with_empty=${2:-0}
  if [ "$with_empty" -eq 1 ]; then
    env -i "PATH=/usr/bin:/bin" "APP_ROOT=$tmp/tree" \
      NEXT_PUBLIC_GOVTOOL_URL=https://gov.tools \
      'NEXT_PUBLIC_API_URL=https://api.example.test/a&b|c\d' \
      NEXT_PUBLIC_EMPTY= \
      PRIVATE_VALUE=secret-NEXT_PUBLIC_marker \
      "$shell" "$script" true > "$tmp/report" 2>&1
  else
    env -i "PATH=/usr/bin:/bin" "APP_ROOT=$tmp/tree" \
      NEXT_PUBLIC_GOVTOOL_URL=https://gov.tools \
      'NEXT_PUBLIC_API_URL=https://api.example.test/a&b|c\d' \
      PRIVATE_VALUE=secret-NEXT_PUBLIC_marker \
      "$shell" "$script" true > "$tmp/report" 2>&1
  fi
  printf '%s' "$?"
}

check() {
  count=$((count + 1))
  if [ "$2" -eq 0 ]; then
    :
  else
    failures=$((failures + 1))
    echo "FAIL [$1] $3"
  fi
}

for shell in $TEST_SHELLS; do
  # Empty value fails the run instead of shipping the placeholder.
  setup_tree
  rc=$(run_entrypoint "$shell" 1)
  check "$shell" "$([ "$rc" -ne 0 ] && echo 0 || echo 1)" \
    "empty NEXT_PUBLIC_EMPTY must fail the run (exit $rc)"
  if grep -q "NEXT_PUBLIC_EMPTY" "$tmp/report"; then
    check "$shell" 0 "failure message must name NEXT_PUBLIC_EMPTY"
  else
    check "$shell" 1 "failure message must name NEXT_PUBLIC_EMPTY"
  fi

  # A missing runtime variable fails if its build token survives.
  setup_tree
  printf 'href="__NEXT_PUBLIC_MISSING__"\n' >> "$tmp/tree/page.html"
  rc=$(run_entrypoint "$shell" 0)
  check "$shell" "$([ "$rc" -ne 0 ] && echo 0 || echo 1)" \
    "unresolved placeholder must fail the run (exit $rc)"
  if grep -q "__NEXT_PUBLIC_MISSING__" "$tmp/report"; then
    check "$shell" 0 "failure message must name the unresolved token"
  else
    check "$shell" 1 "failure message must name the unresolved token"
  fi

  # Populated variables substitute both shapes and literal replacement chars.
  setup_tree
  rc=$(run_entrypoint "$shell" 0)
  check "$shell" "$([ "$rc" -eq 0 ] && echo 0 || echo 1)" \
    "populated run must exit 0 (exit $rc)"
  if grep -Fq '"https://gov.tools"' "$tmp/tree/page.html"; then
    check "$shell" 0 "bare token substitutes"
  else
    check "$shell" 1 "bare token substitutes"
  fi
  if grep -Fq '"https://gov.tools/register_drep"' "$tmp/tree/page.html"; then
    check "$shell" 0 "concatenated token substitutes (the bug)"
  else
    check "$shell" 1 "concatenated token substitutes (the bug)"
  fi
  if grep -Fq '"https://api.example.test/a&b|c\d"' "$tmp/tree/page.html"; then
    check "$shell" 0 "sed replacement characters remain literal"
  else
    check "$shell" 1 "sed replacement characters remain literal"
  fi
  if grep -q "NEXT_PUBLIC" "$tmp/tree/page.html"; then
    check "$shell" 1 "no placeholder token survives"
  else
    check "$shell" 0 "no placeholder token survives"
  fi

  # Deployment URLs must never be baked into immutable static chunks (#735):
  # a document-only token in static/ fails the start, while the same token in
  # server-rendered output is still filled in.
  setup_tree
  mkdir -p "$tmp/tree/static/chunks"
  printf 'gw="__NEXT_PUBLIC_IPFS_GATEWAY__"\n' > "$tmp/tree/static/chunks/1-abc.js"
  rc=$(run_entrypoint "$shell" 0)
  check "$shell" "$([ "$rc" -ne 0 ] && grep -q '1-abc.js' "$tmp/report" && echo 0 || echo 1)" \
    "document-only token in a static chunk must fail the start (exit $rc)"
  setup_tree
  mkdir -p "$tmp/tree/static/chunks"
  printf 'net="__NEXT_PUBLIC_GOVTOOL_URL__"\n' > "$tmp/tree/static/chunks/1-abc.js"
  printf 'window.__1694_PUBLIC_ENV__={"ipfsGateway":"__NEXT_PUBLIC_IPFS_GATEWAY__"}\n' >> "$tmp/tree/page.html"
  rc=$(env -i "PATH=/usr/bin:/bin" "APP_ROOT=$tmp/tree" \
    NEXT_PUBLIC_GOVTOOL_URL=https://gov.tools \
    NEXT_PUBLIC_API_URL=https://api.example.test \
    NEXT_PUBLIC_IPFS_GATEWAY=https://ipfs.example.test \
    "$shell" "$script" true > "$tmp/report" 2>&1; printf '%s' "$?")
  check "$shell" "$([ "$rc" -eq 0 ] && grep -Fq '"ipfsGateway":"https://ipfs.example.test"' "$tmp/tree/page.html" && ! grep -rq 'ipfs.example.test' "$tmp/tree/static" && echo 0 || echo 1)" \
    "document config fills in the page and never a static chunk (exit $rc)"

  # The footer's release and build go into the page, never a static chunk, and
  # a deployment that does not set them still starts.
  for key in RELEASE_VERSION BUILD_NUMBER; do
    setup_tree
    mkdir -p "$tmp/tree/static/chunks"
    printf 'v="__NEXT_PUBLIC_%s__"\n' "$key" > "$tmp/tree/static/chunks/1-abc.js"
    rc=$(run_entrypoint "$shell" 0)
    check "$shell" "$([ "$rc" -ne 0 ] && grep -q '1-abc.js' "$tmp/report" && echo 0 || echo 1)" \
      "$key in a static chunk must fail the start (exit $rc)"
  done
  for release in 'v2.55.0 45999' ''; do
    setup_tree
    printf '<p>Release __NEXT_PUBLIC_RELEASE_VERSION__ · Build __NEXT_PUBLIC_BUILD_NUMBER__</p>\n' >> "$tmp/tree/page.html"
    set -- ${release:+"NEXT_PUBLIC_RELEASE_VERSION=${release% *}" "NEXT_PUBLIC_BUILD_NUMBER=${release#* }"}
    rc=$(env -i "PATH=/usr/bin:/bin" "APP_ROOT=$tmp/tree" "$@" \
      NEXT_PUBLIC_GOVTOOL_URL=https://gov.tools \
      NEXT_PUBLIC_API_URL=https://api.example.test \
      "$shell" "$script" true > "$tmp/report" 2>&1; printf '%s' "$?")
    [ -n "$release" ] && want='Release v2.55.0 · Build 45999' || want='Release unknown · Build unknown'
    check "$shell" "$([ "$rc" -eq 0 ] && grep -Fq "$want" "$tmp/tree/page.html" && echo 0 || echo 1)" \
      "page must read '$want' (exit $rc)"
  done

  # Only the canonical network IDs start the image (#697): the footer label
  # matches the literal "1" while wallet checks use Number(), so "01" would
  # label Preview on a mainnet wallet.
  for id in 0 1 01 ' 1' mainnet; do
    setup_tree
    printf 'data-network-id="__NEXT_PUBLIC_NETWORK_ID__"\n' >> "$tmp/tree/page.html"
    env -i "PATH=/usr/bin:/bin" "APP_ROOT=$tmp/tree" \
      NEXT_PUBLIC_GOVTOOL_URL=https://gov.tools \
      NEXT_PUBLIC_API_URL=https://api.example.test \
      "NEXT_PUBLIC_NETWORK_ID=$id" \
      "$shell" "$script" true > "$tmp/report" 2>&1
    rc=$?
    case "$id" in
      0 | 1)
        check "$shell" "$([ "$rc" -eq 0 ] && grep -Fq "data-network-id=\"$id\"" "$tmp/tree/page.html" && echo 0 || echo 1)" \
          "network ID '$id' must start and substitute (exit $rc)"
        ;;
      *)
        check "$shell" "$([ "$rc" -ne 0 ] && grep -q NEXT_PUBLIC_NETWORK_ID "$tmp/report" && echo 0 || echo 1)" \
          "network ID '$id' must be refused by name (exit $rc)"
        ;;
    esac
  done

  # The Mainnet attribution switch (#683) is always in the build template, so
  # a deployment that never sets it must start with the tag off, not refuse.
  for optin in unset true; do
    setup_tree
    printf 'optin="__NEXT_PUBLIC_TRANSACTION_ATTRIBUTION_MAINNET__"\n' >> "$tmp/tree/page.html"
    if [ "$optin" = unset ]; then set --; expected=false; else set -- "NEXT_PUBLIC_TRANSACTION_ATTRIBUTION_MAINNET=true"; expected=true; fi
    env -i "PATH=/usr/bin:/bin" "APP_ROOT=$tmp/tree" \
      NEXT_PUBLIC_GOVTOOL_URL=https://gov.tools NEXT_PUBLIC_API_URL=https://api.example.test "$@" \
      "$shell" "$script" true > "$tmp/report" 2>&1
    rc=$?
    check "$shell" "$([ "$rc" -eq 0 ] && grep -Fq "optin=\"$expected\"" "$tmp/tree/page.html" && echo 0 || echo 1)" \
      "attribution opt-in $optin starts with $expected (exit $rc)"
  done

  # The legacy claim key feeds the server baseline only; an explicit new
  # value takes precedence, and the old key is not passed to the app.
  for claim_override in inherit false; do
    setup_tree
    if [ "$claim_override" = inherit ]; then
      set --
      expected_claim=true
    else
      set -- "ENTITY_CLAIMS_ENABLED=$claim_override"
      expected_claim=false
    fi
    env -i "PATH=/usr/bin:/bin" "APP_ROOT=$tmp/tree" \
      NEXT_PUBLIC_API_URL=https://api.example.test NEXT_PUBLIC_GOVTOOL_URL=https://gov.tools NEXT_PUBLIC_NETWORK_ID=0 \
      NEXT_PUBLIC_ENTITY_CLAIMS_ENABLED=true "$@" \
      "$shell" "$script" "$shell" -c 'printf "%s:%s" "$ENTITY_CLAIMS_ENABLED" "${NEXT_PUBLIC_ENTITY_CLAIMS_ENABLED-unset}"' > "$tmp/report" 2>&1
    check "$shell" "$(grep -Fxq "$expected_claim:unset" "$tmp/report" && echo 0 || echo 1)" \
      "claim baseline $claim_override is server-only and retains precedence"
  done

  # Files without a token are left alone. Rewriting all of .next once per key
  # (sed -i swaps the inode) kept a CPU-limited pod past its liveness window.
  setup_tree
  printf 'const plain = "no tokens here";\n' > "$tmp/tree/chunk.js"
  inode_before=$(ls -i "$tmp/tree/chunk.js" | awk '{ print $1 }')
  run_entrypoint "$shell" 0 > /dev/null
  inode_after=$(ls -i "$tmp/tree/chunk.js" | awk '{ print $1 }')
  check "$shell" "$([ "$inode_before" = "$inode_after" ] && echo 0 || echo 1)" \
    "files without placeholders are not rewritten"
  if grep -q "PRIVATE_VALUE\|secret-NEXT_PUBLIC_marker" "$tmp/report"; then
    check "$shell" 1 "non-NEXT_PUBLIC keys and values stay out of substitution logs"
  else
    check "$shell" 0 "non-NEXT_PUBLIC keys and values stay out of substitution logs"
  fi
done

echo "entrypoint-placeholder: $count checks, $failures failed"
[ "$failures" -eq 0 ]
