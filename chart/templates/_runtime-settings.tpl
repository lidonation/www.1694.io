{{/* Live settings (#727) for every pod that runs RuntimeConfigService: the private
CMS source once it is configured, and the notification switch, whose deployment
baseline both the backend and the queue jobs read. */}}
{{- define "www-1694.runtimeSettingsEnv" -}}
- name: ADDER_NOTIFICATIONS_ENABLED
  value: {{ .Values.backend.adderNotificationsEnabled | quote }}
{{- with .Values.backend.runtimeConfig }}
{{- if or .sourceUrl .readTokenSecret }}
- name: RUNTIME_CONFIG_SOURCE_URL
  value: {{ required "backend.runtimeConfig.sourceUrl is required with readTokenSecret" .sourceUrl | quote }}
- name: RUNTIME_CONFIG_READ_TOKEN
  valueFrom:
    secretKeyRef:
      name: {{ required "backend.runtimeConfig.readTokenSecret is required with sourceUrl" .readTokenSecret | quote }}
      key: RUNTIME_CONFIG_READ_TOKEN
{{- end }}
{{- end }}
{{- end -}}
