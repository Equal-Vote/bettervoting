#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
kind get clusters | grep -qx bettervoting || { echo 'Run ./start.sh first' >&2; exit 1; }
docker build -t bettervoting:kind .
kind load docker-image bettervoting:kind --name bettervoting
docker build -f kind/Dockerfile.dev -t bettervoting:dev .
kind load docker-image bettervoting:dev --name bettervoting
kubectl --context kind-bettervoting -n starvote rollout restart deployment/star-server
kubectl --context kind-bettervoting -n starvote rollout status deployment/star-server --timeout=5m
kubectl --context kind-bettervoting -n starvote rollout restart deployment/dev-app
kubectl --context kind-bettervoting -n starvote rollout status deployment/dev-app --timeout=5m
ca="$(mkcert -CAROOT)/rootCA.pem"
curl --cacert "$ca" -fsS --max-time 10 \
  --resolve localhost.bettervoting.dev:443:127.0.0.1 \
  https://localhost.bettervoting.dev/ -o /dev/null
echo 'App updated: https://localhost.bettervoting.dev/'
