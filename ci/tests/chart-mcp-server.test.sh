#!/bin/sh
# helm template tests for the MCP server (#859): off unless a deployment turns it
# on, and the backend can tell the clients behind the ingress apart.
set -eu
cd "$(dirname "$0")/../.."
render() {
  helm template mcp chart --show-only templates/deployment.backend.yaml \
    --set ipfs.clusterApiUrl=http://ipfs:9094,ipfs.clusterApiUser=fixture,ipfs.clusterApiPassword=fixture,ipfs.gatewayUrl=http://ipfs:8080 \
    "$@"
}
setting() {
  key=$1
  shift
  render "$@" | sed -n "/name: $key\$/{n;s/.*value: \"\(.*\)\"\$/\1/p;}"
}
fail() {
  echo "FAIL $1" >&2
  exit 1
}
[ "$(setting MCP_SERVER_ENABLED)" = false ] || fail 'the MCP server must be off by default'
[ "$(setting MCP_SERVER_ENABLED -f chart/values.prod.yaml -f chart/values.contabo.yaml)" = false ] ||
  fail 'the MCP server must be off in production'
[ "$(setting MCP_SERVER_ENABLED --set backend.mcpServerEnabled=true)" = true ] ||
  fail 'the setting does not reach the backend'
if render --set-string backend.mcpServerEnabled=true >/dev/null 2>&1; then
  fail 'mcpServerEnabled must reject strings'
fi

# Without the ingress hops every client would share one limit.
proxies=$(setting MCP_TRUSTED_PROXIES)
for hop in 10.42.0.0/16 fd42:42::/56 173.245.48.0/20 2606:4700::/32; do
  case ",$proxies," in *",$hop,"*) ;; *) fail "$hop is not a trusted hop" ;; esac
done
[ "$(printf '%s' "$proxies" | tr ',' '\n' | wc -l)" -lt 32 ] || fail 'the backend takes at most 32 hops'

job() {
  awk -v name="$1:" '/^[^ #][^:]*:/{inside=($0 == name)} inside' .gitlab-ci.yml
}
job app-preview | grep -Fq 'backend.mcpServerEnabled="${PREVIEW_MCP_SERVER_ENABLED:-true}"' ||
  fail 'Preview must turn the MCP server on'
if job production | grep -q 'backend.mcpServerEnabled'; then
  fail 'only the Preview job may turn the MCP server on'
fi
echo 'chart-mcp-server: ok'
