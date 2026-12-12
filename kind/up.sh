#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

for tool in kind kubectl helm docker python3 git curl mkcert openssl; do
  command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 1; }
done
docker info >/dev/null

upstream="$PWD/.kind-upstream"
if [ ! -d "$upstream/.git" ]; then
  git clone --depth 1 https://github.com/Equal-Vote/argocd.git "$upstream"
else
  git -C "$upstream" fetch --depth 1 origin main
  git -C "$upstream" reset --hard origin/main
fi
app_version=$(python3 -c 'import json; print(json.load(open(".kind-upstream/applications/star-server/config.json"))["application"]["revision"])')
ingress_version=$(python3 -c 'import json; print(json.load(open(".kind-upstream/applications/ingress-nginx/config.json"))["application"]["revision"])')
postgres_chart_version=$(python3 -c 'import json; print(json.load(open(".kind-upstream/applications/postgresql/config.json"))["application"]["revision"])')
keycloak_chart_version=$(python3 -c 'import json; print(json.load(open(".kind-upstream/applications/keycloak/config.json"))["application"]["revision"])')
helm repo add bitnami https://charts.bitnami.com/bitnami --force-update >/dev/null
postgres_upstream_tag=$(helm show values bitnami/postgresql --version "$postgres_chart_version" | awk '/^image:/{found=1} found && /^  tag:/ && !tag {tag=$2} END {print tag}')
keycloak_upstream_tag=$(helm show values bitnami/keycloak --version "$keycloak_chart_version" | awk '/^image:/{found=1} found && /^  tag:/ && !tag {tag=$2} END {print tag}')
postgres_version=${postgres_upstream_tag%%-*}
postgres_version=${postgres_version%.*}
keycloak_version=${keycloak_upstream_tag%%-*}
if [ -z "$postgres_version" ] || [ -z "$keycloak_version" ]; then
  echo 'Could not derive database and Keycloak versions from production charts' >&2
  exit 1
fi
echo "Using Argo CD $(git -C "$upstream" rev-parse --short HEAD): app chart $app_version, ingress chart $ingress_version, PostgreSQL $postgres_version, Keycloak $keycloak_version"

generated=$(mktemp -d)
trap 'rm -rf "$generated"' EXIT
mkdir -p .kind-local
# shellcheck source=kind/local-tls.sh
source kind/local-tls.sh
ca_root=$(mkcert_caroot)
if [ ! -s .kind-local/tls.crt ] || [ ! -s .kind-local/tls.key ] || \
  [ ! -s "$ca_root/rootCA.pem" ] || \
  ! openssl verify -CAfile "$ca_root/rootCA.pem" .kind-local/tls.crt >/dev/null 2>&1 || \
  ! openssl x509 -in .kind-local/tls.crt -noout -checkend 86400 >/dev/null 2>&1 || \
  ! openssl x509 -in .kind-local/tls.crt -noout -checkhost bettervoting.local >/dev/null 2>&1 || \
  ! openssl x509 -in .kind-local/tls.crt -noout -checkhost auth.bettervoting.local >/dev/null 2>&1 || \
  ! openssl x509 -in .kind-local/tls.crt -noout -checkhost prod.bettervoting.local >/dev/null 2>&1 || \
  ! openssl x509 -in .kind-local/tls.crt -noout -checkhost mail.bettervoting.local >/dev/null 2>&1 || \
  ! cmp -s <(openssl x509 -in .kind-local/tls.crt -pubkey -noout 2>/dev/null) \
        <(openssl pkey -in .kind-local/tls.key -pubout 2>/dev/null); then
  mkcert -cert-file .kind-local/tls.crt -key-file .kind-local/tls.key \
    bettervoting.local auth.bettervoting.local \
    prod.bettervoting.local mail.bettervoting.local
fi
sed -e "s/__POSTGRES_VERSION__/$postgres_version/" \
    -e "s/__KEYCLOAK_VERSION__/$keycloak_version/" \
    kind/resources.yaml > "$generated/resources.yaml"
python3 - "$PWD" "$generated/cluster.yaml" <<'PY'
import json
import sys
from pathlib import Path
source = Path('kind/cluster.yaml').read_text()
Path(sys.argv[2]).write_text(source.replace('__REPO_PATH__', json.dumps(sys.argv[1])))
PY
# The checked-in dump came from PostgreSQL 17; this GUC is absent in 16.
sed '/^SET transaction_timeout = 0;$/d' test-data.sql > "$generated/test-data.sql"

if ! kind get clusters | grep -qx bettervoting; then
  kind create cluster --name bettervoting --config "$generated/cluster.yaml"
else
  # A marker checks mount identity even when Docker Desktop rewrites host paths.
  marker=$(mktemp "$PWD/.kind-local/mount-check.XXXXXXXX")
  if ! MSYS2_ARG_CONV_EXCL=/workspace docker exec bettervoting-control-plane test -f "/workspace/.kind-local/$(basename "$marker")"; then
    rm -f "$marker"
    echo 'The existing kind cluster does not mount this checkout. Back up any local data before deleting and recreating the cluster, or use the checkout it already mounts.' >&2
    exit 1
  fi
  rm -f "$marker"
fi

context=kind-bettervoting
current_pg_image=$(kubectl --context "$context" -n starvote get deployment postgresql -o jsonpath='{.spec.template.spec.containers[0].image}' 2>/dev/null || true)
if [ -n "$current_pg_image" ]; then
  current_pg_major=${current_pg_image#postgres:}
  current_pg_major=${current_pg_major%%.*}
  target_pg_major=${postgres_version%%.*}
  if [ "$current_pg_major" != "$target_pg_major" ]; then
    echo "PostgreSQL major version changed ($current_pg_image -> postgres:$postgres_version). Migrate or remove the local kind cluster before updating its persistent data." >&2
    exit 1
  fi
fi
kubectl --context "$context" apply -f "$generated/resources.yaml"
for namespace in starvote keycloak; do
  kubectl --context "$context" -n "$namespace" create secret tls local-tls \
    --cert=.kind-local/tls.crt --key=.kind-local/tls.key \
    --dry-run=client -o yaml | kubectl --context "$context" apply -f -
done

# The init files only run when the Postgres volume is empty.
kubectl --context "$context" -n starvote create configmap postgresql-init \
  --from-file=00-test-data.sql="$generated/test-data.sql" \
  --from-literal=01-keycloak.sql='CREATE DATABASE keycloak;' \
  --dry-run=client -o yaml | kubectl --context "$context" apply -f -

realm_file="$generated/realm.json"
python3 - "$realm_file" <<'PY'
import json
import sys
realms = json.load(open('dev-realm.json'))
for realm in realms:
    if realm.get('realm') == 'Dev':
        for client in realm.get('clients', []):
            if client.get('clientId') == 'web':
                redirects = client.setdefault('redirectUris', [])
                for local in ('https://bettervoting.local/*', 'https://prod.bettervoting.local/*'):
                    if local not in redirects:
                        redirects.append(local)
json.dump(realms, open(sys.argv[1], 'w'))
PY
kubectl --context "$context" -n keycloak create configmap dev-realm \
  --from-file=realm.json="$realm_file" --dry-run=client -o yaml | \
  kubectl --context "$context" apply -f -

helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx --force-update
helm --kube-context "$context" upgrade --install ingress-nginx ingress-nginx/ingress-nginx \
  --version "$ingress_version" --namespace ingress-nginx --create-namespace \
  -f "$upstream/applications/ingress-nginx/values.yaml" \
  -f kind/ingress-values.yaml \
  --wait --timeout 5m

docker build -t bettervoting:kind .
kind load docker-image bettervoting:kind --name bettervoting
kubectl --context "$context" -n starvote rollout status deployment/postgresql --timeout=5m
kubectl --context "$context" -n keycloak rollout status deployment/keycloak --timeout=5m

# Realm imports do not modify an existing database. Preserve existing client
# redirects while adding the local URLs needed by an already-created realm.
MSYS2_ARG_CONV_EXCL='*' kubectl --context "$context" -n keycloak exec deployment/keycloak -- \
  /opt/keycloak/bin/kcadm.sh get clients -r Dev -q clientId=web \
  --fields id,clientId,redirectUris --no-config --server http://localhost:8080 \
  --realm master --user "${KEYCLOAK_ADMIN_USER:-admin}" --password "${KEYCLOAK_ADMIN_PASSWORD:-admin}" \
  > "$generated/clients.json"
client_id=$(python3 - "$generated/clients.json" "$generated/client-update.json" <<'PY'
import json
import sys

with open(sys.argv[1]) as source:
    clients = [client for client in json.load(source) if client.get("clientId") == "web"]
if len(clients) != 1:
    raise SystemExit("Expected exactly one Keycloak Dev/web client.")
client = clients[0]
redirects = client.get("redirectUris") or []
for local in ("https://bettervoting.local/*", "https://prod.bettervoting.local/*"):
    if local not in redirects:
        redirects.append(local)
with open(sys.argv[2], "w") as target:
    json.dump(redirects, target)
print(client["id"])
PY
)
redirects=$(< "$generated/client-update.json")
MSYS2_ARG_CONV_EXCL='*' kubectl --context "$context" -n keycloak exec deployment/keycloak -- \
  /opt/keycloak/bin/kcadm.sh update "clients/$client_id" -r Dev -s "redirectUris=$redirects" \
  --no-config --server http://localhost:8080 --realm master \
  --user "${KEYCLOAK_ADMIN_USER:-admin}" --password "${KEYCLOAK_ADMIN_PASSWORD:-admin}"

# Earlier local manifests used the same resource names before the app chart was
# adopted. Migrate only those resources that have no Helm owner annotation.
if kubectl --context "$context" -n starvote get deployment star-server >/dev/null 2>&1; then
  owner=$(kubectl --context "$context" -n starvote get deployment star-server -o jsonpath='{.metadata.annotations.meta\.helm\.sh/release-name}')
  if [ -z "$owner" ]; then
    kubectl --context "$context" -n starvote delete deployment,service,ingress star-server --ignore-not-found
  fi
fi
helm --kube-context "$context" upgrade --install star-server \
  oci://registry.gitlab.com/devopscoop/charts/app \
  --version "$app_version" --namespace starvote \
  -f "$upstream/applications/star-server/values.yaml" \
  -f kind/star-server-values.yaml \
  --wait --timeout 5m
kubectl --context "$context" -n starvote rollout restart deployment/star-server
kubectl --context "$context" -n starvote rollout status deployment/star-server --timeout=5m
docker build -f kind/Dockerfile.dev -t bettervoting:dev .
kind load docker-image bettervoting:dev --name bettervoting
kubectl --context "$context" apply -f kind/mailpit.yaml
kubectl --context "$context" -n starvote rollout status deployment/mailpit --timeout=5m
kubectl --context "$context" apply -f kind/dev-resources.yaml
kubectl --context "$context" -n starvote rollout restart deployment/dev-app
kubectl --context "$context" -n starvote rollout status deployment/dev-app --timeout=5m
ca="$ca_root/rootCA.pem"
local_curl --cacert "$ca" -fsS --max-time 10 --resolve prod.bettervoting.local:443:127.0.0.1 \
  https://prod.bettervoting.local/ -o /dev/null
local_curl --cacert "$ca" -fsS --max-time 10 --resolve bettervoting.local:443:127.0.0.1 \
  https://bettervoting.local/ -o /dev/null
local_curl --cacert "$ca" -fsS --max-time 10 --resolve auth.bettervoting.local:443:127.0.0.1 \
  https://auth.bettervoting.local/realms/Dev -o /dev/null
local_curl --cacert "$ca" -fsS --max-time 10 --resolve mail.bettervoting.local:443:127.0.0.1 \
  https://mail.bettervoting.local/ -o /dev/null

echo 'Live app: https://bettervoting.local/'
echo 'Production image: https://prod.bettervoting.local/'
echo 'Keycloak: https://auth.bettervoting.local/'
echo 'Mailpit: https://mail.bettervoting.local/'
