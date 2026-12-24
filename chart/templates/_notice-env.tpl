{{/* What writing a notice needs, in the backend and in the queue jobs (#811): links to the
site and which chat channels are configured. The webhook secrets stay with the backend. */}}
{{- define "www-1694.noticeEnv" -}}
{{- $network := .Values.cardanoApi.network }}
{{- if .Values.backend.adderNotificationsEnabled }}
- name: NOTIFICATION_SITE_ORIGIN
  value: {{ required "Adder notifications require cardanoApi.network preview or mainnet" (get (dict "preview" "https://preview.1694.io" "mainnet" "https://www.1694.io") $network) | quote }}
{{- $secret := printf "%s-notifications-%s" .Chart.Name $network }}
- name: NOTIFICATION_TELEGRAM_BOT_TOKEN
  valueFrom:
    secretKeyRef:
      name: {{ $secret | quote }}
      key: NOTIFICATION_TELEGRAM_BOT_TOKEN
{{- /* Discord DMs stay off until every key exists in the same Secret. */}}
{{- range $key := list "NOTIFICATION_DISCORD_CLIENT_ID" "NOTIFICATION_DISCORD_CLIENT_SECRET" "NOTIFICATION_DISCORD_BOT_TOKEN" "NOTIFICATION_DISCORD_REDIRECT_URI" "NOTIFICATION_DISCORD_INVITE_URL" }}
- name: {{ $key }}
  valueFrom:
    secretKeyRef:
      name: {{ $secret | quote }}
      key: {{ $key }}
      optional: true
{{- end }}
{{- /* Email (#768) stays off until its signing key exists too. It sends with the claim mail
SMTP settings, and mailbox providers post one-click unsubscribes to the API. */}}
- name: NOTIFICATION_API_ORIGIN
  value: {{ with .Values.gateway.api | default .Values.ingress.api }}{{ printf "https://%s" . | quote }}{{ else }}""{{ end }}
- name: NOTIFICATION_EMAIL_SECRET
  valueFrom:
    secretKeyRef:
      name: {{ $secret | quote }}
      key: NOTIFICATION_EMAIL_SECRET
      optional: true
{{- /* Browser notifications (#769) stay off until their signing key exists too. */}}
- name: NOTIFICATION_VAPID_PRIVATE_KEY
  valueFrom:
    secretKeyRef:
      name: {{ $secret | quote }}
      key: NOTIFICATION_VAPID_PRIVATE_KEY
      optional: true
{{- /* Signal stays off until the chart runs signal-cli for this network. */}}
{{- if .Values.signalCli.enabled }}
- name: NOTIFICATION_SIGNAL_RPC_URL
  value: {{ printf "http://%s-signal-cli:8080" .Chart.Name | quote }}
- name: NOTIFICATION_SIGNAL_NUMBER
  valueFrom:
    secretKeyRef:
      name: {{ $secret | quote }}
      key: NOTIFICATION_SIGNAL_NUMBER
{{- end }}
{{- end }}
{{- end -}}
