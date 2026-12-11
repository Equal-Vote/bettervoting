#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

case "$(uname -s)" in
  Linux) os=linux ;;
  Darwin) os=darwin ;;
  *) echo 'Supported systems: Linux and macOS' >&2; exit 1 ;;
esac
case "$(uname -m)" in
  x86_64|amd64) arch=amd64 ;;
  aarch64|arm64) arch=arm64 ;;
  *) echo 'Supported architectures: amd64 and arm64' >&2; exit 1 ;;
esac

if ! command -v docker >/dev/null 2>&1; then
  echo 'Docker is not installed or not on PATH. Install Docker (Docker Desktop with WSL integration on Windows), then rerun ./start.sh.' >&2
  exit 1
fi
docker info >/dev/null 2>&1 || { echo 'Start Docker and ensure this user can access it, then rerun ./start.sh' >&2; exit 1; }

# shellcheck source=kind/dependencies.sh
source ./kind/dependencies.sh
ensure_dependencies "$os"

tool_dir="$PWD/.kind-tools/${os}-${arch}"
mkdir -p "$tool_dir"
if [ ! -x "$tool_dir/kind" ]; then
  curl -fsSL --retry 3 "https://kind.sigs.k8s.io/dl/v0.30.0/kind-${os}-${arch}" -o "$tool_dir/kind"
  chmod +x "$tool_dir/kind"
fi
if [ ! -x "$tool_dir/kubectl" ]; then
  curl -fsSL --retry 3 "https://dl.k8s.io/release/v1.34.0/bin/${os}/${arch}/kubectl" -o "$tool_dir/kubectl"
  chmod +x "$tool_dir/kubectl"
fi
if [ ! -x "$tool_dir/helm" ]; then
  archive=$(mktemp)
  trap 'rm -f "$archive"' EXIT
  curl -fsSL --retry 3 "https://get.helm.sh/helm-v3.22.0-${os}-${arch}.tar.gz" -o "$archive"
  tar -xzOf "$archive" "${os}-${arch}/helm" > "$tool_dir/helm"
  chmod +x "$tool_dir/helm"
fi
if [ ! -x "$tool_dir/mkcert" ]; then
  curl -fsSL --retry 3 \
    "https://github.com/FiloSottile/mkcert/releases/download/v1.4.4/mkcert-v1.4.4-${os}-${arch}" \
    -o "$tool_dir/mkcert"
  chmod +x "$tool_dir/mkcert"
fi

if [ "${1:-}" = --host-only ]; then
  PATH="$tool_dir:$PATH" ./kind/setup-host.sh
  exit 0
fi
if [ -t 0 ] && [ "${SKIP_HOST_SETUP:-0}" != 1 ] && [ "${1:-}" != --app-only ]; then
  PATH="$tool_dir:$PATH" ./kind/setup-host.sh
fi

if [ "${1:-}" = --app-only ]; then
  PATH="$tool_dir:$PATH" ./kind/update-app.sh
else
  PATH="$tool_dir:$PATH" ./kind/up.sh
fi
