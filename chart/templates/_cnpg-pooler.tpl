{{- /*
CNPG >= 1.31: the PgBouncer instance manager pushes its log over OTLP/gRPC too.
Pooler pods get no CNPG-provided name variables, so the identity comes from the
downward API. Empty when cnpgOtel is off.
*/ -}}
{{- define "www-1694.poolerLogEnv" -}}
{{- with .Values.cnpgOtel }}
{{- if .enabled -}}
- name: OTEL_EXPORTER_OTLP_ENDPOINT
  value: {{ .endpoint | quote }}
- name: OTEL_EXPORTER_OTLP_PROTOCOL
  value: grpc
- name: OTEL_EXPORTER_OTLP_INSECURE
  value: "true"
- name: OTEL_SERVICE_NAME
  valueFrom:
    fieldRef:
      fieldPath: metadata.labels['cnpg.io/poolerName']
- name: OTEL_POD_NAME
  valueFrom:
    fieldRef:
      fieldPath: metadata.name
- name: OTEL_POD_NAMESPACE
  valueFrom:
    fieldRef:
      fieldPath: metadata.namespace
- name: OTEL_RESOURCE_ATTRIBUTES
  value: k8s.namespace.name=$(OTEL_POD_NAMESPACE),k8s.pod.name=$(OTEL_POD_NAME)
{{- end }}
{{- end }}
{{- end -}}
