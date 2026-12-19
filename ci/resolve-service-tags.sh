# Sourced by deploy jobs: . ci/resolve-service-tags.sh <namespace>
# A service whose build job ran arrives with its *_IMAGE_TAG from that job's
# dotenv. A service that did not rebuild keeps the image its newest ready
# ReplicaSet runs, because this pipeline never pushed a tag for it. Only a
# first install (nothing ready yet) falls back to the pipeline tag.
_rst_namespace=$1
_rst_ready=

_rst_resolve() {
  eval "_rst_tag=\${$1:-}"
  if [ -z "$_rst_tag" ]; then
    if [ -z "$_rst_ready" ]; then
      _rst_ready=$(kubectl -n "$_rst_namespace" get replicasets \
        --sort-by=.metadata.creationTimestamp \
        -o jsonpath='{range .items[?(@.status.readyReplicas>0)]}{.metadata.ownerReferences[0].name} {.spec.template.spec.containers[?(@.name=="app")].image}{"\n"}{end}' \
        2>/dev/null) || _rst_ready=
      _rst_ready=${_rst_ready:-none}
    fi
    _rst_image=$(printf '%s\n' "$_rst_ready" | awk -v d="$2" '$1 == d { image = $2 } END { print image }')
    _rst_tag=${_rst_image##*:}
    [ -n "$_rst_image" ] && [ "$_rst_tag" != "$_rst_image" ] || _rst_tag=$CI_APPLICATION_TAG
    echo "$1 not rebuilt in this pipeline; keeping $_rst_tag" >&2
  fi
  export "$1=$_rst_tag"
}

_rst_resolve FRONTEND_IMAGE_TAG www-1694-frontend
_rst_resolve BACKEND_IMAGE_TAG www-1694-backend
_rst_resolve QUEUE_IMAGE_TAG www-1694-queue-backend
unset -f _rst_resolve
unset _rst_namespace _rst_ready _rst_tag _rst_image
