#!/bin/sh
set -e

# Runtime placeholder substitution (#228). The image is built once with
# placeholder tokens and filled in at container start, so one image serves
# preview and production. The build-time template
# (ENV_FILE_NEXT_PUBLIC_TEMPLATE) sets every NEXT_PUBLIC_* value to the
# delimited form __KEY__, and Next.js inlines those tokens into the bundle
# and the prerendered HTML, including concatenated URLs such as
# "__KEY__/register_drep", which the old quoted-only match could never see.
#
# APP_ROOT overrides the scan root in tests (default /app/.next).
APP_ROOT="${APP_ROOT:-/app/.next}"

# The footer selects its network label from the literal ID in the markup,
# while wallet checks read it as a number (#697). Accept only the two
# canonical values so the label and the wallet network cannot disagree.
case "${NEXT_PUBLIC_NETWORK_ID-0}" in
  0 | 1) ;;
  *)
    echo "ERROR: NEXT_PUBLIC_NETWORK_ID must be 0 (Preview) or 1 (Mainnet)." >&2
    exit 1
    ;;
esac

# Legacy deployments still supply the old public key. The server alone now
# reads the baseline, so never substitute its value into built client assets.
export ENTITY_CLAIMS_ENABLED="${ENTITY_CLAIMS_ENABLED-${NEXT_PUBLIC_ENTITY_CLAIMS_ENABLED-false}}"
unset NEXT_PUBLIC_ENTITY_CLAIMS_ENABLED

# Deployment URLs reach the browser through the document, never through
# /_next/static, whose file names never change and which browsers and the CDN
# cache as immutable (#735). A token for one of them in a static asset means a
# client module reads it with a literal process.env access; refuse to start
# rather than bake a value that a later redeploy can never replace.
document_keys='NEXT_PUBLIC_ADA_HANDLE_ENABLED|NEXT_PUBLIC_BASE_URL_API|NEXT_PUBLIC_BASE_URL_GOVTOOL_API|NEXT_PUBLIC_BUILD_NUMBER|NEXT_PUBLIC_IPFS_GATEWAY|NEXT_PUBLIC_PDF_BASE_URL|NEXT_PUBLIC_RELEASE_VERSION'
if [ -d "$APP_ROOT/static" ]; then
  baked_file=$(grep -rlE "__(${document_keys})__|[\"'](${document_keys})[\"']" "$APP_ROOT/static" 2>/dev/null | head -n 1 || true)
  if [ -n "$baked_file" ]; then
    echo "ERROR: $baked_file inlines a document-only public setting; read it through urls (#735)." >&2
    exit 1
  fi
fi

# The build template always carries the Mainnet attribution token (#683).
# Default it to off so deployments that never set it still start.
export NEXT_PUBLIC_TRANSACTION_ATTRIBUTION_MAINNET="${NEXT_PUBLIC_TRANSACTION_ATTRIBUTION_MAINNET-false}"

# The chart passes the release and build the footer shows. A deployment that
# does not, such as a rollback to an older chart, must still start.
export NEXT_PUBLIC_RELEASE_VERSION="${NEXT_PUBLIC_RELEASE_VERSION:-unknown}"
export NEXT_PUBLIC_BUILD_NUMBER="${NEXT_PUBLIC_BUILD_NUMBER:-unknown}"

# One sed program for every key, applied once to each file that carries a
# token. Rewriting the whole tree once per key outran the liveness probe on a
# CPU-limited pod. Keys sorted by length descending so a shorter key never
# claims part of a longer one. Match the key, not arbitrary values containing
# NEXT_PUBLIC_, so unrelated environment values never enter substitution logs.
sed_program=$(mktemp)
trap 'rm -f "$sed_program"' EXIT

printenv | grep '^NEXT_PUBLIC_[A-Za-z0-9_]*=' | awk -F= '{ print length($1), $0 }' | sort -rn | cut -d' ' -f2- | while IFS='=' read -r key value; do
  if [ -n "$key" ] && [ -z "$value" ]; then
    echo "ERROR: $key is set but empty; refusing to ship its placeholder." >&2
    exit 1
  fi
  if [ -n "$key" ] && [ -n "$value" ]; then
    # Escape every character that is special in a sed replacement using | as
    # the delimiter. This preserves URLs and IDs containing &, | or \.
    safe_value=$(printf '%s\n' "$value" | sed 's/[\\&|]/\\&/g')

    printf 'Replacing %s...\n' "$key"

    # Delimited token first: unanchored, so it matches inside a longer
    # string (the concatenated-URL case). Legacy bare placeholders support
    # images built before the template switch; drop those two expressions
    # once every running image carries delimited tokens.
    printf '%s\n' \
      "s|__${key}__|$safe_value|g" \
      "s|\"$key\"|\"$safe_value\"|g" \
      "s|'$key'|'$safe_value'|g" >> "$sed_program"
  fi
done

placeholder_pattern="__NEXT_PUBLIC_[A-Za-z0-9_]+__|\"NEXT_PUBLIC_[A-Za-z0-9_]+\"|'NEXT_PUBLIC_[A-Za-z0-9_]+'"

if [ -s "$sed_program" ]; then
  grep -rlE "$placeholder_pattern" "$APP_ROOT"/ | while IFS= read -r file; do
    sed -i -f "$sed_program" "$file"
  done
fi
rm -f "$sed_program"

# A key missing from the runtime environment never enters the loop above.
# Refuse to start if its build token remains, instead of serving broken links.
unresolved_file=$(find "$APP_ROOT"/ -type f -exec grep -lE "$placeholder_pattern" {} + 2>/dev/null | head -n 1)
if [ -n "$unresolved_file" ]; then
  unresolved_token=$(grep -Eo "$placeholder_pattern" "$unresolved_file" | head -n 1)
  echo "ERROR: unresolved placeholder $unresolved_token remains in $unresolved_file; refusing to start." >&2
  exit 1
fi

exec "$@"
