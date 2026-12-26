{{/* The platform payment key: the backend signs sponsored fees and team votes with
it, the queue publishes action surveys (#809) and tells them from other polls (#811). An unset Secret name mounts nothing. */}}
{{- define "www-1694.platformWalletEnv" -}}
{{- with .Values.backend.votingCenterWalletSecret }}
- name: VOTING_CENTER_PLATFORM_PAYMENT_KEY
  valueFrom:
    secretKeyRef:
      name: {{ . | quote }}
      key: payment-key
{{- end }}
{{- end -}}
