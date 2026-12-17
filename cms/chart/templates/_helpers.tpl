{{- define "cms.name" -}}
{{- printf "%s-payload" (.Release.Name | trunc 40 | trimSuffix "-") -}}
{{- end -}}

{{- define "cms.env" -}}
- name: CMS_ENVIRONMENT
  value: {{ .Values.environment | quote }}
- name: CMS_DATABASE_URL
  valueFrom:
    secretKeyRef:
      name: {{ include "cms.name" . }}-db-app
      key: uri
- name: PAYLOAD_SECRET
  valueFrom:
    secretKeyRef:
      name: {{ .Values.sessionSecret | quote }}
      key: PAYLOAD_SECRET
{{- end -}}

{{- define "cms.runtimeEnv" -}}
{{- with .Values.runtimeConfig }}
{{- if .network }}
- name: RUNTIME_CONFIG_NETWORK
  value: {{ .network | quote }}
- name: RUNTIME_CONFIG_READ_TOKEN
  valueFrom:
    secretKeyRef:
      name: {{ .readTokenSecret | quote }}
      key: RUNTIME_CONFIG_READ_TOKEN
{{- end }}
{{- end }}
{{- end -}}
