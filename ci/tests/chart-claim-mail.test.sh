#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."

scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
cp -R chart "$scratch/chart"
chart_dir="$scratch/chart"
render() {
  helm template claim-mail "$chart_dir" \
    --set ipfs.clusterApiUrl=http://ipfs:9094,ipfs.clusterApiUser=fixture,ipfs.clusterApiPassword=fixture,ipfs.gatewayUrl=http://ipfs:8080 \
    "$@"
}

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

assert_key() {
  expected=$(printf %s "$2" | base64 | tr -d '\n')
  grep -Fxq "  $1: \"$expected\"" "$scratch/secret" || {
    printf 'Unexpected or missing %s for %s\n' "$1" "$mode" >&2
    exit 1
  }
}

render > "$scratch/disabled"
if grep -q 'www-1694-claim-mail-secrets' "$scratch/disabled"; then
  echo 'Unconfigured chart must not load claim mail credentials' >&2
  exit 1
fi

if render --set claimMail.mode=sandbox > "$scratch/missing" 2>&1; then
  echo 'Sandbox must not render without credentials' >&2
  exit 1
fi
grep -Fq 'claim mail SMTP username is required' "$scratch/missing" ||
  fail 'Missing credentials must name the absent SMTP username'

if render --set claimMail.mode=typo > "$scratch/invalid" 2>&1; then
  echo 'A mistyped SMTP mode must not fall back to live sending' >&2
  exit 1
fi
grep -Eq 'claimMail[./]mode' "$scratch/invalid" ||
  fail 'A mistyped SMTP mode must be rejected by name'

printf 'username=smtp-fixture\n' > "$chart_dir/claim_mail_env"
if render --set claimMail.mode=sandbox > "$scratch/malformed" 2>&1; then
  fail 'A malformed credentials file must not render'
fi
grep -Fq 'claim_mail_env must be a JSON object' "$scratch/malformed" ||
  fail 'A malformed credentials file must be reported as such, not as a missing username'

printf '%s' '{"username":"smtp-fixture","password":"fixture+=\\secret"}' > "$chart_dir/claim_mail_env"
for mode in sandbox live; do
  render --set "claimMail.mode=$mode" -s templates/secret.claim-mail.yaml > "$scratch/secret"
  case "$mode" in
    sandbox) assert_key CLAIM_MAIL_SMTP_HOST sandbox.smtp.mailtrap.io; assert_key CLAIM_MAIL_SMTP_PORT 2525 ;;
    live) assert_key CLAIM_MAIL_SMTP_HOST live.smtp.mailtrap.io; assert_key CLAIM_MAIL_SMTP_PORT 587 ;;
  esac
  assert_key CLAIM_MAIL_FROM_ADDRESS 1694@postmaster.2lovelaces.io
  assert_key CLAIM_MAIL_SMTP_USER smtp-fixture
  assert_key CLAIM_MAIL_SMTP_PASSWORD 'fixture+=\secret'
done

# The backend sends claim confirmations and the queue sends the rest (#812). Only their
# app containers (not the migration init containers) load this Secret.
for app in backend queue; do
  render --set claimMail.mode=sandbox -s "templates/deployment.$app.yaml" > "$scratch/$app"
  awk '/^      containers:/ { api=1 } /www-1694-claim-mail-secrets/ { if (!api) exit 1; refs++ } END { if (refs != 1) exit 1 }' "$scratch/$app" ||
    fail "Only the $app app container must load claim mail credentials"
done
render --set claimMail.mode=live -s templates/deployment.queue.yaml > "$scratch/queue-live"
[ "$(grep -h 'checksum/claim-mail:' "$scratch/queue" "$scratch/queue-live" | sort -u | wc -l)" = 2 ] ||
  fail 'Changing the claim mail Secret must restart the queue pods'
render --set claimMail.mode=sandbox -s templates/deployment.frontend.yaml > "$scratch/other"
if grep -q 'www-1694-claim-mail-secrets' "$scratch/other"; then
  echo 'The frontend must not load claim mail credentials' >&2
  exit 1
fi

# Upgrades with preserveExistingAppEnv keep the stored credentials as-is and
# still route by mode. Mock only the Kubernetes lookup.
helper="$chart_dir/templates/_preserved-env.tpl"
lookup='lookup "v1" "Secret" .root.Values.namespace (printf "%s-%s-secrets" .root.Chart.Name .suffix)'
[ "$(grep -cF "$lookup" "$helper")" = 1 ] || fail 'preservedEnv lookup changed; update this test'
sed "s|$lookup|index .root.Values.testSecrets .suffix|" "$helper" > "$scratch/helper" && cp "$scratch/helper" "$helper"
b64() { printf %s "$1" | base64 | tr -d '\n'; }
{
  printf 'namespace: default\npreserveExistingAppEnv: true\ntestSecrets:\n'
  for suffix in backend queue global frontend claim-mail; do
    printf '  %s:\n    type: Opaque\n    metadata:\n      annotations:\n' "$suffix"
    printf '        meta.helm.sh/release-name: claim-mail\n        meta.helm.sh/release-namespace: default\n'
    printf '    data:\n      FIXTURE: "%s"\n' "$(b64 fixture)"
  done
  printf '      CLAIM_MAIL_SMTP_USER: "%s"\n' "$(b64 smtp-fixture)"
  printf '      CLAIM_MAIL_SMTP_PASSWORD: "%s"\n' "$(b64 'fixture+=\secret')"
} > "$scratch/preserved.yaml"
if render --namespace default -f "$scratch/preserved.yaml" --set claimMail.mode=live > /dev/null 2>&1; then
  fail 'Preserved deploys must refuse a chart that also carries claim_mail_env'
fi
rm "$chart_dir/claim_mail_env"
for mode in sandbox live; do
  render --namespace default -f "$scratch/preserved.yaml" --set "claimMail.mode=$mode" -s templates/secret.claim-mail.yaml > "$scratch/secret" ||
    fail "Preserved $mode deploy must render from the stored Secret"
  assert_key CLAIM_MAIL_SMTP_USER smtp-fixture
  assert_key CLAIM_MAIL_SMTP_PASSWORD 'fixture+=\secret'
  case "$mode" in
    sandbox) assert_key CLAIM_MAIL_SMTP_HOST sandbox.smtp.mailtrap.io ;;
    live) assert_key CLAIM_MAIL_SMTP_HOST live.smtp.mailtrap.io ;;
  esac
done

# Deploy wiring: only protected Preview refs get Sandbox, only production goes
# live, and indexer-only deploys neither change the mode nor ship credentials.
awk '
  /^[A-Za-z0-9_.-]+:[[:space:]]*$/ { job = $1; sub(/:$/, "", job); next }
  /claimMail\.mode|claim_mail_env|CLAIM_MAIL_SMTP_CREDENTIALS/ { sub(/^[[:space:]]+/, ""); print job ": " $0 }
' .gitlab-ci.yml > "$scratch/ci"
if grep -Ev '^(app-preview|production): ' "$scratch/ci"; then
  fail 'Only app-preview and production may configure claim mail'
fi
grep -Eq '^production: --set-string claimMail[.]mode=live [^ ]$' "$scratch/ci" ||
  fail 'production must pin claimMail.mode=live'
# shellcheck disable=SC2016 # matches the literal CI variable reference
grep -Eq '^app-preview: --set-string claimMail[.]mode="[$]claim_mail_mode" [^ ]$' "$scratch/ci" ||
  fail 'app-preview must pass the protected-ref claim mail mode'
if grep -E '^app-preview: .*claimMail\.mode=(sandbox|live)' "$scratch/ci"; then
  fail 'app-preview must not hard-code a claim mail mode'
fi
awk '/^app-preview:/ { a=1 } a && /claim_mail_mode=disabled/ { d=NR } a && /CI_COMMIT_REF_PROTECTED" = true/ { p=NR } a && /claim_mail_mode=sandbox/ { s=NR } /^production:/ { a=0 } END { exit !(d && p && s && d < p && p < s) }' .gitlab-ci.yml ||
  fail 'app-preview must default to disabled and select sandbox only on protected refs'

printf 'claim-mail: sandbox/live routing, credential validation, preserved credentials, deploy wiring and backend/queue-only injection passed\n'
