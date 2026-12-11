{{- /* CNPG application credentials and pooler address shared by every container that talks to PostgreSQL. */ -}}
{{- define "www-1694.databaseEnv" -}}
- name: DATABASE_USERNAME
  valueFrom:
    secretKeyRef:
      name: www-1694-cnpg-cluster-app
      key: username
- name: DATABASE_PASSWORD
  valueFrom:
    secretKeyRef:
      name: www-1694-cnpg-cluster-app
      key: password
- name: DATABASE_NAME
  valueFrom:
    secretKeyRef:
      name: www-1694-cnpg-cluster-app
      key: dbname
- name: DATABASE_HOST
  value: www-1694-cnpg-pooler
- name: DATABASE_PORT
  value: "5432"
{{- end -}}
