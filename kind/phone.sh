#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
if [ "$#" -ne 1 ]; then
  echo 'Usage: ./phone.sh <your-computer-LAN-IPv4-address>' >&2
  exit 1
fi

wheel_dir="$PWD/.kind-tools/phone-wheels"
mkdir -p "$wheel_dir"
wheels=()
while read -r expected url; do
  url=${url%$'\r'}
  wheel="$wheel_dir/${url##*/}"
  if [ ! -f "$wheel" ] || [ "$(openssl dgst -sha256 "$wheel" | awk '{print $NF}')" != "$expected" ]; then
    temporary=$(mktemp "$wheel_dir/.download.XXXXXXXX")
    trap 'rm -f "$temporary"' EXIT
    curl -fsSL --retry 3 "$url" -o "$temporary"
    if [ "$(openssl dgst -sha256 "$temporary" | awk '{print $NF}')" != "$expected" ]; then
      echo "Checksum mismatch for ${url##*/}" >&2
      exit 1
    fi
    mv -f "$temporary" "$wheel"
    trap - EXIT
  fi
  wheels+=("$wheel")
done < kind/phone-requirements.txt

source kind/local-tls.sh
ca_root=$(mkcert_caroot)
if [ ! -f "$ca_root/rootCA.pem" ]; then
  echo 'Local public CA is missing. Run ./start.sh first.' >&2
  exit 1
fi
if ! local_curl --cacert "$ca_root/rootCA.pem" -fsS --max-time 10 \
  --resolve bettervoting.local:443:127.0.0.1 https://bettervoting.local/ -o /dev/null; then
  echo 'The local HTTPS app is unavailable. Run ./start.sh first.' >&2
  exit 1
fi
echo "Phone CA certificate (public only): $ca_root/rootCA.pem"
echo 'Never copy or share rootCA-key.pem.'
exec python3 kind/phone.py "$1" "${wheels[@]}"
