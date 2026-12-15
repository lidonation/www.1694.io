#!/bin/sh
set -eu

# The infrastructure project allowlists 1694.io for CI job-token access.
gateway_rev=1671251b8647107c07cab9659b16c9b2ce1efa7e
vectors=docs/specs/ui-ux/assets/26-survey-vectors

# An explicit source path lets developers run this against a local checkout.
if [ "$#" -gt 0 ]; then
    gateway_src=$1
else
    : "${CI_JOB_TOKEN:?Pass an adapter/src directory outside CI}"
    scratch=$(mktemp -d)
    trap 'rm -rf "$scratch"' EXIT
    gateway_src=$scratch/adapter/src
    base=https://gitlab.2lovelaces.io/api/v4/projects/4/repository/files
    for path in \
        dbsync/governance_cbor.rs \
        dbsync/native/surveys/payload.rs \
        dbsync/native/surveys/decide.rs \
        dbsync/native/surveys/tally.rs; do
        encoded=$(printf '%s' "helm_repo/koios-gateway/adapter/src/$path" | sed 's@/@%2F@g')
        mkdir -p "$gateway_src/$(dirname "$path")"
        curl --fail --silent --show-error --retry 2 --max-time 60 \
            --header "JOB-TOKEN: $CI_JOB_TOKEN" \
            --output "$gateway_src/$path" "$base/$encoded/raw?ref=$gateway_rev"
    done
fi

python3 "$vectors/gateway_xcheck.py" --prepare "$gateway_src"
if [ "$#" -gt 0 ]; then
    cargo build --locked --release --manifest-path "$vectors/gateway-xcheck/Cargo.toml"
    python3 "$vectors/gateway_xcheck.py"
else
    # Public job traces must not show source excerpts or gateway panic details.
    if ! cargo build --locked --release --manifest-path "$vectors/gateway-xcheck/Cargo.toml" \
        >"$scratch/build.log" 2>&1 || ! python3 "$vectors/gateway_xcheck.py" 2>"$scratch/check.log"; then
        echo 'Pinned gateway cross-check failed; reproduce with an authorized local source checkout.' >&2
        exit 1
    fi
fi
