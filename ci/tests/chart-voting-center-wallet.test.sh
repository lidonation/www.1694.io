#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."

scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
render() {
  helm template voting-fees chart \
    --set ipfs.clusterApiUrl=http://ipfs:9094,ipfs.clusterApiUser=fixture,ipfs.clusterApiPassword=fixture,ipfs.gatewayUrl=http://ipfs:8080 \
    "$@"
}

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

render > "$scratch/disabled"
if grep -q 'VOTING_CENTER_PLATFORM_PAYMENT_KEY' "$scratch/disabled"; then
  fail 'An unset wallet Secret must not inject the platform payment key'
fi

render --set backend.votingCenterWalletSecret=voting-center-wallet > "$scratch/enabled"
awk '/^# Source: /{source=$3} /VOTING_CENTER_PLATFORM_PAYMENT_KEY/{print source}' "$scratch/enabled" > "$scratch/sources"
[ "$(sort -u "$scratch/sources")" = 'www-1694/templates/deployment.backend.yaml' ] ||
  fail 'Only the backend deployment may receive the platform payment key'
grep -A4 'VOTING_CENTER_PLATFORM_PAYMENT_KEY' "$scratch/enabled" | grep -q 'name: "voting-center-wallet"' ||
  fail 'The platform payment key must come from the named Secret'
grep -A5 'VOTING_CENTER_PLATFORM_PAYMENT_KEY' "$scratch/enabled" | grep -q 'key: payment-key' ||
  fail 'The platform payment key must use the payment-key entry'

if render --set backend.votingCenterWalletSecret=Not_A_Secret > "$scratch/invalid" 2>&1; then
  fail 'An invalid Secret name must be rejected by the values schema'
fi
grep -q 'votingCenterWalletSecret' "$scratch/invalid" ||
  fail 'An invalid Secret name must be reported by name'

grep -A1 'name: VOTING_CENTER_SURVEY_PUBLISH_ENABLED' "$scratch/disabled" | grep -q 'value: "false"' ||
  fail 'Automatic survey publication must default to off'
render --set backend.votingCenterSurveyPublishEnabled=true > "$scratch/publisher"
grep -A1 'name: VOTING_CENTER_SURVEY_PUBLISH_ENABLED' "$scratch/publisher" | grep -q 'value: "true"' ||
  fail 'The backend must receive the explicit publication opt-in'

# Mainnet shows donations only for the owner-confirmed platform wallet address.
render -f chart/values.prod.yaml -f chart/values.contabo.yaml > "$scratch/mainnet"
grep -A1 'name: VOTING_CENTER_VERIFIED_DONATION_DESTINATION' "$scratch/mainnet" |
  grep -q 'value: "mainnet:addr1vxvp5jm0sxgcxu097sv7l2aq8924sq9mec35ayf337e53aqczsy6f"' ||
  fail 'Mainnet must carry its confirmed donation destination'
render -f chart/values.contabo.yaml > "$scratch/preview"
if grep -q 'mainnet:addr1' "$scratch/preview"; then
  fail 'Preview must never receive the mainnet donation destination'
fi

echo 'voting center wallet and publisher chart checks passed'
