#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

temp_dir=$(mktemp -d)
trap 'rm -rf "$temp_dir"' EXIT
project="$temp_dir/project with spaces"
mkdir -p "$project/kind/windows-bin" "$temp_dir/bin"
cp start.sh "$project/start.sh"

cat > "$temp_dir/bin/uname" <<'EOF'
#!/usr/bin/env bash
case "$1" in -s) echo MINGW64_NT-10.0 ;; -m) echo "${TEST_ARCH:-x86_64}" ;; esac
EOF
cat > "$temp_dir/bin/docker" <<'EOF'
#!/usr/bin/env bash
[ "$1" = info ]
EOF
cat > "$temp_dir/bin/git" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
cat > "$temp_dir/bin/cygpath" <<'EOF'
#!/usr/bin/env bash
if [ "$2" = 'C:\test ca' ]; then printf '%s\n' '/c/test ca'; else printf '%s\n' "$2"; fi
EOF
cat > "$temp_dir/bin/mkcert" <<'EOF'
#!/usr/bin/env bash
case "$1" in
  -CAROOT) printf 'C:\\test ca\r\n' ;;
  -install)
    if [ "${FAIL_MKCERT:-0}" = 1 ]; then exit 17; fi
    printf 'stores: %s\n' "${TRUST_STORES:-unset}"
    ;;
  *) exit 1 ;;
esac
EOF
cat > "$temp_dir/bin/powershell.exe" <<'EOF'
#!/usr/bin/env bash
case "$*" in *-File*) exit 0 ;; esac
mkdir -p "$PYTHON_DEST"
touch "$PYTHON_DEST/python.exe"
EOF
cat > "$temp_dir/bin/curl" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$DOWNLOAD_LOG"
if [ -n "${FAIL_DOWNLOAD:-}" ] && [[ "$*" == *"$FAIL_DOWNLOAD"* ]]; then exit 1; fi
while [ "$#" -gt 0 ]; do
  if [ "$1" = -o ]; then shift; printf 'stub\n' > "$1"; exit; fi
  shift
done
exit 1
EOF
cat > "$temp_dir/bin/tar" <<'EOF'
#!/usr/bin/env bash
printf 'stub\n'
EOF
cat > "$temp_dir/bin/wsl.exe" <<'EOF'
#!/usr/bin/env bash
echo 'Unexpected WSL invocation' >&2
exit 1
EOF
cat > "$project/kind/setup-host.sh" <<'EOF'
#!/usr/bin/env bash
printf 'Host setup with %s\n' "$KIND_PYTHON"
command -v docker-credential-desktop
EOF
cat > "$project/kind/phone-usb.sh" <<'EOF'
#!/usr/bin/env bash
printf 'USB setup for %s\n' "$1"
EOF
chmod +x "$temp_dir/bin/"* "$project/kind/setup-host.sh"

export DOWNLOAD_LOG="$temp_dir/downloads"
export ProgramFiles="$temp_dir/program files"
mkdir -p "$ProgramFiles/Docker/Docker/resources/bin"
touch "$ProgramFiles/Docker/Docker/resources/bin/docker-credential-desktop.exe"
chmod +x "$ProgramFiles/Docker/Docker/resources/bin/docker-credential-desktop.exe"
export PATH="$temp_dir/bin:/usr/bin:/bin"
output=$(bash "$project/start.sh" --host-only)
case "$output" in
  *"Host setup with $project/.kind-tools/windows-amd64/python/python.exe"*) ;;
  *) echo "FAIL: Git Bash did not launch native host setup: $output" >&2; exit 1 ;;
esac
case "$output" in
  *"$ProgramFiles/Docker/Docker/resources/bin/docker-credential-desktop"*) ;;
  *) echo 'FAIL: Docker Desktop credential helper is not on PATH' >&2; exit 1 ;;
esac
for asset in python-3.13.11-embed-amd64.zip kind-windows-amd64 kubectl.exe \
  helm-v3.22.0-windows-amd64.tar.gz mkcert-v1.4.4-windows-amd64.exe; do
  grep -Fq "$asset" "$DOWNLOAD_LOG" || { echo "FAIL: missing download $asset" >&2; exit 1; }
done

before=$(wc -l < "$DOWNLOAD_LOG")
bash "$project/start.sh" --host-only >/dev/null
after=$(wc -l < "$DOWNLOAD_LOG")
[ "$before" = "$after" ] || { echo 'FAIL: cached tools were downloaded again' >&2; exit 1; }
[ "$(bash "$project/start.sh" --phone-usb 192.0.2.1)" = 'USB setup for 192.0.2.1' ] || {
  echo 'FAIL: USB setup was not dispatched' >&2
  exit 1
}

rm "$project/.kind-tools/windows-amd64/kubectl.exe"
if FAIL_DOWNLOAD=kubectl bash "$project/start.sh" --host-only >/dev/null 2>&1; then
  echo 'FAIL: download failure was not reported' >&2
  exit 1
fi
[ ! -e "$project/.kind-tools/windows-amd64/kubectl.exe" ] || {
  echo 'FAIL: failed download left a cached executable' >&2
  exit 1
}
bash "$project/start.sh" --host-only >/dev/null

: > "$DOWNLOAD_LOG"
TEST_ARCH=arm64 bash "$project/start.sh" --host-only >/dev/null
grep -Fq 'kind-windows-amd64' "$DOWNLOAD_LOG" || {
  echo 'FAIL: Windows ARM64 did not use the available kind binary' >&2
  exit 1
}

source kind/local-tls.sh
[ "$(mkcert_caroot)" = '/c/test ca' ] || {
  echo 'FAIL: Windows mkcert CA path was not converted' >&2
  exit 1
}
curl() { printf '%s\n' "$@"; }
expected=$(printf '%s\n' --ssl-revoke-best-effort --cacert '/c/test ca/rootCA.pem')
[ "$(local_curl --cacert '/c/test ca/rootCA.pem')" = "$expected" ] || {
  echo 'FAIL: Windows HTTPS checks did not enable best-effort revocation' >&2
  exit 1
}

[ "$(env -u TRUST_STORES bash kind/setup-host.sh)" = 'stores: system,nss' ] || {
  echo 'FAIL: host setup did not default to browser trust stores' >&2
  exit 1
}
[ "$(TRUST_STORES=system,java bash kind/setup-host.sh)" = 'stores: system,java' ] || {
  echo 'FAIL: host setup ignored the requested trust stores' >&2
  exit 1
}
if FAIL_MKCERT=1 bash kind/setup-host.sh >/dev/null 2>&1; then
  echo 'FAIL: host setup ignored an mkcert failure' >&2
  exit 1
fi

echo 'Windows launcher tests passed.'
