{{/* Dotted IPv4 string -> integer, for prefix comparisons. Input is schema-validated. */}}
{{- define "dingo-adder-preview.ipv4" -}}
{{- $octets := splitList "." . -}}
{{- add (mul (int64 (index $octets 0)) 16777216) (mul (int64 (index $octets 1)) 65536) (mul (int64 (index $octets 2)) 256) (int64 (index $octets 3)) -}}
{{- end -}}

{{/*
IANA IPv4 special-purpose and non-unicast ranges a relay must never fall in.
224.0.0.0/3 covers multicast (224/4), reserved 240/4 and limited broadcast.
*/}}
{{- define "dingo-adder-preview.assertPublicRelays" -}}
{{- $reserved := list
      "0.0.0.0/8" "10.0.0.0/8" "100.64.0.0/10" "127.0.0.0/8" "169.254.0.0/16"
      "172.16.0.0/12" "192.0.0.0/24" "192.0.2.0/24" "192.88.99.0/24"
      "192.168.0.0/16" "198.18.0.0/15" "198.51.100.0/24" "203.0.113.0/24"
      "224.0.0.0/3" -}}
{{- range $address := . -}}
{{- $ip := include "dingo-adder-preview.ipv4" $address | int64 -}}
{{- range $cidr := $reserved -}}
{{- $parts := splitList "/" $cidr -}}
{{- $network := include "dingo-adder-preview.ipv4" (first $parts) | int64 -}}
{{- $block := int64 1 -}}
{{- range until (sub 32 (int (last $parts)) | int) }}{{ $block = mul $block 2 }}{{ end -}}
{{- if eq (div $ip $block) (div $network $block) -}}
{{- fail (printf "relayAddresses entry %s is in reserved range %s; supply approved globally routable Preview IPv4 relays" $address $cidr) -}}
{{- end -}}
{{- end -}}
{{- end -}}
{{- end -}}
