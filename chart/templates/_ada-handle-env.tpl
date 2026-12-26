{{/* Rolls the pods that call the Handle API when an ADA_HANDLE_* value in backend_env
changes: the rollback runbook turns the API switch off with a redeploy (#753), and a
Secret update alone never restarts running pods. The queue refreshes DRep handles (#814). */}}
{{- define "www-1694.adaHandleEnvChecksum" -}}
{{- $secret := include (print $.Template.BasePath "/secret.backend.yaml") . | fromYaml }}
{{- $data := $secret.data | default dict }}
{{- $env := list }}
{{- range $key := keys $data | sortAlpha }}
{{- if hasPrefix "ADA_HANDLE_" $key }}
{{- $env = append $env (printf "%s=%s" $key (index $data $key)) }}
{{- end }}
{{- end }}
{{- join "\n" $env | sha256sum }}
{{- end -}}
