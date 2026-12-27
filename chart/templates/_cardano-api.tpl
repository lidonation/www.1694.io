{{- define "www-1694.cardanoApiEnv" -}}
{{- $api := .Values.cardanoApi | default dict -}}
{{- $network := $api.network | default "" -}}
{{- if not (has $network (list "preview" "mainnet")) -}}
{{- fail "cardanoApi.network must be preview or mainnet. For a legacy --reuse-values release, run a full app deploy with the current values files first." -}}
{{- end -}}
- name: CARDANO_NETWORK
  value: {{ $network | quote }}
- name: CARDANO_API_URL
  value: {{ printf "http://koios-gateway-%s-koios-gateway.koios-gateway.svc.cluster.local/api/v0" $network | quote }}
- name: CARDANO_API_PROJECT_ID
  valueFrom:
    secretKeyRef:
      name: {{ printf "%s-backend-secrets" .Chart.Name }}
      key: CARDANO_API_PROJECT_ID
{{- end -}}

{{- /* The treasury tracking job's own gateway (#867). The job is off without a network or a key. */ -}}
{{- define "www-1694.treasuryTrackingEnv" -}}
{{- $network := .Values.queue.treasuryTrackingNetwork | default "" -}}
{{- if not (has $network (list "" "preview" "mainnet")) -}}
{{- fail "queue.treasuryTrackingNetwork must be empty, preview or mainnet" -}}
{{- end -}}
- name: TREASURY_TRACKING_NETWORK
  value: {{ $network | quote }}
- name: TREASURY_TRACKING_API_URL
  value: {{ if $network }}{{ printf "http://koios-gateway-%s-koios-gateway.koios-gateway.svc.cluster.local/api/v0" $network | quote }}{{ else }}""{{ end }}
{{- /* On its own network the site's key fits; elsewhere the queue Secret holds one for that gateway. */}}
{{- if eq $network .Values.cardanoApi.network }}
- name: TREASURY_TRACKING_API_PROJECT_ID
  valueFrom:
    secretKeyRef:
      name: {{ printf "%s-backend-secrets" .Chart.Name }}
      key: CARDANO_API_PROJECT_ID
{{- end }}
{{- end -}}
