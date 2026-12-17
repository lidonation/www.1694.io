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
{{- if .observerService }}
- name: RUNTIME_CONFIG_OBSERVER_URL
  value: {{ printf "http://%s.%s.svc.cluster.local" .observerService .allowFrom.namespace | quote }}
{{- end }}
{{- if .promotionKeySecret }}
{{- $key := ternary "RUNTIME_CONFIG_PROMOTION_PRIVATE_KEY" "RUNTIME_CONFIG_PROMOTION_PUBLIC_KEY" (eq .network "preview") }}
- name: {{ $key }}
  valueFrom:
    secretKeyRef:
      name: {{ .promotionKeySecret | quote }}
      key: {{ $key }}
{{- end }}
{{- end }}
{{- end }}
{{- end -}}
