{{/* Claim mail SMTP mode: disabled (default), sandbox or live. Anything else fails the render. */}}
{{- define "www-1694.claimMailMode" -}}
{{- $mode := (.Values.claimMail | default dict).mode | default "disabled" -}}
{{- if not (has $mode (list "disabled" "sandbox" "live")) -}}
{{- fail "claimMail.mode must be disabled, sandbox or live" -}}
{{- end -}}
{{- $mode -}}
{{- end -}}
