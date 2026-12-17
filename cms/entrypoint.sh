#!/bin/sh
set -eu
: "${CMS_DATABASE_URL:?missing CMS database URL}"
: "${CMS_ENVIRONMENT:?missing CMS environment}"
if [ "${#PAYLOAD_SECRET}" -lt 32 ]; then
  echo 'PAYLOAD_SECRET must be at least 32 characters' >&2
  exit 1
fi
exec "$@"
