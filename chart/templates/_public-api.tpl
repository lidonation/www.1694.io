{{- /* The public API's own database login (#900): read-only, through its own small pooler. */ -}}
{{- define "www-1694.publicApi.databaseEnv" -}}
- name: DATABASE_USERNAME
  valueFrom:
    secretKeyRef:
      name: "{{ .Chart.Name }}-public-api-database"
      key: username
- name: DATABASE_PASSWORD
  valueFrom:
    secretKeyRef:
      name: "{{ .Chart.Name }}-public-api-database"
      key: password
- name: DATABASE_NAME
  value: {{ .Values.cnpg.bootstrap.database | quote }}
- name: DATABASE_HOST
  value: "{{ .Chart.Name }}-public-api-pooler"
- name: DATABASE_PORT
  value: "5432"
{{- end -}}

{{- define "www-1694.publicApi.labels" -}}
app: "public-api"
service: "public-api"
{{- end -}}

{{- define "www-1694.publicApi.redisLabels" -}}
app: "public-api-redis"
service: "public-api-redis"
{{- end -}}
