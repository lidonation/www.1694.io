{{/* App env keys the chart never copies from env files or preserved Secrets:
obsolete provider routes and chart-owned runtime settings. */}}
{{- define "www-1694.droppedAppEnvKeys" -}}
{{- list "BLOCKFROST_NETWORK_URL_FALLBACK" "BLOCKFROST_NETWORK_PROJECT_ID_FALLBACK" "TREASURY_DREP_TURNOUT_ENABLED" | toJson -}}
{{- end -}}
