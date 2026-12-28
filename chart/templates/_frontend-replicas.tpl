{{/*
With autoscaling on, keep the live replica count (within the autoscaler's
bounds), so a deploy during a traffic spike does not scale the site down.
*/}}
{{- define "www-1694.frontendReplicas" -}}
{{- $min := int .Values.frontend.replicaCount -}}
{{- $scaling := .Values.frontend.autoscaling | default dict -}}
{{- $replicas := $min -}}
{{- if and $scaling.enabled (gt $min 0) -}}
{{- $live := lookup "apps/v1" "Deployment" .Values.namespace (printf "%s-frontend" .Chart.Name) | default dict -}}
{{- $replicas = max $min (min (int (dig "spec" "replicas" $min $live)) (int $scaling.maxReplicas)) -}}
{{- end -}}
{{- $replicas -}}
{{- end -}}
