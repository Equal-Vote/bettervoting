#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

case "$(uname -s)" in
  Linux) os=linux ;;
  Darwin) os=darwin ;;
  MINGW*|MSYS*) os=windows ;;
  *) echo 'Supported systems: Linux, macOS, and Windows with Git Bash or WSL2' >&2; exit 1 ;;
esac
case "$(uname -m)" in
  x86_64|amd64) arch=amd64 ;;
  aarch64|arm64) arch=arm64 ;;
  *) echo 'Supported architectures: amd64 and arm64' >&2; exit 1 ;;
esac

if [ "$os" = windows ]; then
  docker_desktop_bin="$(cygpath -u "${ProgramFiles:-C:\\Program Files}")/Docker/Docker/resources/bin"
  if [ -f "$docker_desktop_bin/docker-credential-desktop.exe" ]; then
    PATH="$PATH:$docker_desktop_bin"
    export PATH
  fi
fi

if ! command -v docker >/dev/null 2>&1; then
  echo 'Docker is not installed or not on PATH. Install Docker Desktop on Windows, then rerun ./start.sh.' >&2
  exit 1
fi
docker info >/dev/null 2>&1 || { echo 'Start Docker and ensure this user can access it, then rerun ./start.sh' >&2; exit 1; }

tool_dir="$PWD/.kind-tools/${os}-${arch}"
mkdir -p "$tool_dir"

if [ "$os" = windows ]; then
  for tool in curl tar git openssl cygpath powershell.exe; do
    command -v "$tool" >/dev/null 2>&1 || { echo "Missing Git Bash dependency: $tool" >&2; exit 1; }
  done
  if [ ! -f "$tool_dir/python/.complete" ] || [ ! -f "$tool_dir/python/python.exe" ]; then
    archive="$tool_dir/python-embed.zip"
    trap 'rm -f "$archive"' EXIT
    curl -fsSL --retry 3 "https://www.python.org/ftp/python/3.13.11/python-3.13.11-embed-${arch}.zip" -o "$archive"
    mkdir -p "$tool_dir/python"
    PYTHON_ARCHIVE=$(cygpath -w "$archive") PYTHON_DEST=$(cygpath -w "$tool_dir/python") \
      powershell.exe -NoProfile -NonInteractive -Command \
      '$ErrorActionPreference = "Stop"; Expand-Archive -LiteralPath $env:PYTHON_ARCHIVE -DestinationPath $env:PYTHON_DEST -Force'
    touch "$tool_dir/python/.complete"
    rm -f "$archive"
    trap - EXIT
  fi
  export KIND_PYTHON="$tool_dir/python/python.exe"
  PATH="$PWD/kind/windows-bin:$PATH"
  export PATH
  suffix=.exe
else
  # shellcheck source=kind/dependencies.sh
  source ./kind/dependencies.sh
  ensure_dependencies "$os"
  suffix=''
fi

download_tool() {
  local url=$1 destination=$2 temporary
  temporary=$(mktemp "$tool_dir/.download.XXXXXXXX")
  if ! curl -fsSL --retry 3 "$url" -o "$temporary"; then
    rm -f "$temporary"
    return 1
  fi
  chmod +x "$temporary"
  mv -f "$temporary" "$destination"
}

kind_arch=$arch
if [ "$os" = windows ] && [ "$arch" = arm64 ]; then
  kind_arch=amd64
fi
if [ ! -x "$tool_dir/kind$suffix" ]; then
  download_tool "https://kind.sigs.k8s.io/dl/v0.30.0/kind-${os}-${kind_arch}" "$tool_dir/kind$suffix"
fi
if [ ! -x "$tool_dir/kubectl$suffix" ]; then
  download_tool "https://dl.k8s.io/release/v1.34.0/bin/${os}/${arch}/kubectl${suffix}" "$tool_dir/kubectl$suffix"
fi
if [ ! -x "$tool_dir/helm$suffix" ]; then
  archive=$(mktemp)
  temporary=$(mktemp "$tool_dir/.helm.XXXXXXXX")
  trap 'rm -f "$archive" "$temporary"' EXIT
  curl -fsSL --retry 3 "https://get.helm.sh/helm-v3.22.0-${os}-${arch}.tar.gz" -o "$archive"
  tar -xzOf "$archive" "${os}-${arch}/helm${suffix}" > "$temporary"
  chmod +x "$temporary"
  mv -f "$temporary" "$tool_dir/helm$suffix"
  rm -f "$archive"
  trap - EXIT
fi
if [ ! -x "$tool_dir/mkcert$suffix" ]; then
  download_tool \
    "https://github.com/FiloSottile/mkcert/releases/download/v1.4.4/mkcert-v1.4.4-${os}-${arch}${suffix}" \
    "$tool_dir/mkcert$suffix"
fi

if [ "${1:-}" = --phone-usb ]; then
  shift
  PATH="$tool_dir:$PATH" bash ./kind/phone-usb.sh "$@"
  exit $?
fi
if [ "${1:-}" = --phone ]; then
  shift
  PATH="$tool_dir:$PATH" bash ./kind/phone.sh "$@"
  exit $?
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
