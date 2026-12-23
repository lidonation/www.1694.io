{{- /* What the backend and the queue pods both need to write to people on chat channels (#810). */ -}}
{{- define "www-1694.notificationSiteOrigin" -}}
{{ get (dict "preview" "https://preview.1694.io" "mainnet" "https://www.1694.io") .Values.cardanoApi.network }}
{{- end -}}

{{- /* Signal stays off until the chart runs signal-cli for this network. */ -}}
{{- define "www-1694.signalEnv" -}}
{{- if .Values.signalCli.enabled -}}
- name: NOTIFICATION_SIGNAL_RPC_URL
  value: {{ printf "http://%s-signal-cli:8080" .Chart.Name | quote }}
- name: NOTIFICATION_SIGNAL_NUMBER
  valueFrom:
    secretKeyRef:
      name: {{ printf "%s-notifications-%s" .Chart.Name .Values.cardanoApi.network | quote }}
      key: NOTIFICATION_SIGNAL_NUMBER
{{- end -}}
{{- end -}}
