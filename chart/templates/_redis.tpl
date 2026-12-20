{{/*
Redis host for the backend and queue: the operator-managed master Service in
HA mode (it follows Sentinel failovers), else the single standalone instance.
*/}}
{{- define "www-1694.redisHost" -}}
{{- if .Values.redis.ha.enabled -}}www-1694-redis-ha-master{{- else -}}www-1694-redis-cluster{{- end -}}
{{- end -}}
