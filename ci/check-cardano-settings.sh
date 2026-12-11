#!/bin/sh
# Validate the backend and queue files without logging any credential or file contents.
# Mirrors what the applications enforce at startup, so a missing setting stops the
# deploy instead of crash-looping the backend or silently deferring every chain request.
set +x
set -eu
if [ "$#" -ne 2 ] || [ ! -f "$1" ] || [ ! -r "$1" ] || [ ! -f "$2" ] || [ ! -r "$2" ]; then
  echo 'ERROR: readable ENV_FILE_BACKEND and ENV_FILE_QUEUE are required for Cardano gateway authentication, site origins and request quota.' >&2
  exit 1
fi
awk '
  function error(message) { print "ERROR: " message; failed=1 }
  function whole(file, name) { return count[file, name]==1 && value[file, name] ~ /^[0-9]+$/ }
  /^[A-Z0-9_]+=/ {
    file=(FILENAME==ARGV[1]) ? "ENV_FILE_BACKEND" : "ENV_FILE_QUEUE"
    name=substr($0, 1, index($0, "=")-1)
    count[file, name]++
    value[file, name]=substr($0, index($0, "=")+1)
  }
  END {
    id=value["ENV_FILE_BACKEND", "CARDANO_API_PROJECT_ID"]
    if (count["ENV_FILE_BACKEND", "CARDANO_API_PROJECT_ID"]!=1 || length(id)<32 || id ~ /[^A-Za-z0-9_-]/)
      error("ENV_FILE_BACKEND must contain exactly one unquoted CARDANO_API_PROJECT_ID with at least 32 letters, digits, underscores or hyphens. Use the environment gateway client key; internal DNS still requires authentication.")

    koios=value["ENV_FILE_BACKEND", "KOIOS_TREASURY_URL"]
    if (count["ENV_FILE_BACKEND", "KOIOS_TREASURY_URL"]!=1 || koios !~ /^https:\/\/[^ ?#@"]+$/)
      error("ENV_FILE_BACKEND must contain exactly one unquoted https KOIOS_TREASURY_URL without credentials, query or fragment. The backend reads the treasury from Koios and refuses to start without it.")

    origins=(count["ENV_FILE_BACKEND", "AUTH_ALLOWED_ORIGINS"]==1)
    total=split(value["ENV_FILE_BACKEND", "AUTH_ALLOWED_ORIGINS"], origin, ",")
    for (i=1; i<=total; i++)
      if (origin[i] !~ /^https?:\/\/[a-z0-9.-]+(:[0-9]+)?$/) origins=0
    if (!origins || !total)
      error("ENV_FILE_BACKEND must contain exactly one unquoted AUTH_ALLOWED_ORIGINS listing comma-separated lowercase site origins such as https://www.example, with no path, trailing slash or spaces. The backend refuses to start without it.")

    files[1]="ENV_FILE_BACKEND"; files[2]="ENV_FILE_QUEUE"
    for (i=1; i<=2; i++) {
      file=files[i]
      daily=value[file, "CARDANO_DAILY_LIMIT"]
      batch=value[file, "CARDANO_BATCH_DAILY_LIMIT"]
      hour=value[file, "CARDANO_QUOTA_RESET_UTC_HOUR"]
      if (!whole(file, "CARDANO_DAILY_LIMIT") || !whole(file, "CARDANO_BATCH_DAILY_LIMIT") || !whole(file, "CARDANO_QUOTA_RESET_UTC_HOUR") || daily+0>80000 || batch+0>daily+0 || hour+0>23)
        error(file " must contain exactly one unquoted CARDANO_DAILY_LIMIT (0-80000), CARDANO_BATCH_DAILY_LIMIT (0 up to the daily limit) and CARDANO_QUOTA_RESET_UTC_HOUR (0-23). Unset limits default to 0 and defer every chain request; see docs/blockfrost-quota-rollout.md.")
    }
    if (!failed && (value["ENV_FILE_BACKEND", "CARDANO_DAILY_LIMIT"]+0!=value["ENV_FILE_QUEUE", "CARDANO_DAILY_LIMIT"]+0 || value["ENV_FILE_BACKEND", "CARDANO_BATCH_DAILY_LIMIT"]+0!=value["ENV_FILE_QUEUE", "CARDANO_BATCH_DAILY_LIMIT"]+0 || value["ENV_FILE_BACKEND", "CARDANO_QUOTA_RESET_UTC_HOUR"]+0!=value["ENV_FILE_QUEUE", "CARDANO_QUOTA_RESET_UTC_HOUR"]+0))
      error("ENV_FILE_BACKEND and ENV_FILE_QUEUE must set identical CARDANO_DAILY_LIMIT, CARDANO_BATCH_DAILY_LIMIT and CARDANO_QUOTA_RESET_UTC_HOUR; both applications share one request budget.")
    exit failed
  }
' "$1" "$2" >&2
