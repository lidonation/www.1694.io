{{/* Per-service image references (Refs #758). Each service tag defaults to
the shared pipeline tag so deploys that --set only image.tag (or charts that
never set the per-service tag) keep working. */}}
{{- define "www-1694.backendImage" -}}
{{- $tag := .Values.backend.image.tag | default .Values.image.tag -}}
{{- printf "%s:%s" .Values.backend.image.repository $tag -}}
{{- end -}}
{{- define "www-1694.queueImage" -}}
{{- $tag := .Values.queue.image.tag | default .Values.image.tag -}}
{{- printf "%s:%s" .Values.queue.image.repository $tag -}}
{{- end -}}
{{- define "www-1694.frontendImage" -}}
{{- $tag := .Values.frontend.image.tag | default .Values.image.tag -}}
{{- printf "%s:%s" .Values.frontend.image.repository $tag -}}
{{- end -}}
