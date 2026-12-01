{{/* Shared Preview policy; production (page) renders nothing here. */}}
{{- define "www-1694.searchIndexing.robotsHeader" -}}
{{- if eq .Values.searchIndexing "noindex" -}}
- {name: X-Robots-Tag, value: noindex}
{{- end -}}
{{- end -}}

{{/* Release-local Middleware, first in the chain so it also wraps redirects. */}}
{{- define "www-1694.searchIndexing.ingressPrefix" -}}
{{- if eq .Values.searchIndexing "noindex" -}}
{{ .Values.namespace }}-{{ .Chart.Name }}-search-indexing@kubernetescrd,
{{- end -}}
{{- end -}}
