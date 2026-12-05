{{- define "www-1694.treasuryDRepTurnoutEnv" -}}
{{- $analytics := .Values.analytics | default dict -}}
- name: TREASURY_DREP_TURNOUT_ENABLED
  value: {{ dig "treasuryDRepTurnoutEnabled" false $analytics | quote }}
{{- end -}}
