#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

temp_dir=$(mktemp -d)
trap 'rm -rf "$temp_dir"' EXIT
project="$temp_dir/project with spaces"
mkdir -p "$project/kind" "$temp_dir/bin" "$temp_dir/CA with spaces"
cp kind/phone-usb.sh kind/local-tls.sh "$project/kind/"
printf 'public certificate\n' > "$temp_dir/CA with spaces/rootCA.pem"
printf 'private key\n' > "$temp_dir/CA with spaces/rootCA-key.pem"
cat > "$temp_dir/bin/mkcert" <<'EOF'
#!/usr/bin/env bash
[ "$1" = -CAROOT ]
printf '%s\n' "$TEST_CA"
EOF
cat > "$temp_dir/bin/adb" <<'EOF'
#!/usr/bin/env bash
case "$1" in
  get-state)
    if [ "${FAIL_DEVICE:-0}" = 1 ]; then exit 1; fi
    printf 'device\r\n'
    ;;
  push)
    if [ "${FAIL_PUSH:-0}" = 1 ]; then exit 1; fi
    cmp "$2" "$TEST_CA/rootCA.pem"
    printf '%s\n' "$3" > "$TEST_DESTINATION"
    ;;
  shell) [ "$*" = 'shell am start -a android.settings.SECURITY_SETTINGS' ] ;;
  *) exit 1 ;;
esac
EOF
cat > "$project/kind/phone.sh" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$1" > "$TEST_LISTENER"
EOF
chmod +x "$temp_dir/bin/"*
export PATH="$temp_dir/bin:$PATH"
export TEST_CA="$temp_dir/CA with spaces"
export TEST_DESTINATION="$temp_dir/destination"
export TEST_LISTENER="$temp_dir/listener"

cd "$project"
printf '\n' | bash kind/phone-usb.sh 192.0.2.1 >/dev/null
grep -Eq '^/sdcard/Download/bettervoting-ca-.*\.crt$' "$TEST_DESTINATION"
[ "$(cat "$TEST_LISTENER")" = 192.0.2.1 ]

rm "$TEST_DESTINATION" "$TEST_LISTENER"
if FAIL_DEVICE=1 bash kind/phone-usb.sh 192.0.2.1 </dev/null >/dev/null 2>&1; then
  echo 'FAIL: missing or unauthorized device was accepted' >&2
  exit 1
fi
if FAIL_PUSH=1 bash kind/phone-usb.sh 192.0.2.1 </dev/null >/dev/null 2>&1; then
  echo 'FAIL: failed certificate transfer was accepted' >&2
  exit 1
fi
[ ! -e "$TEST_DESTINATION" ] && [ ! -e "$TEST_LISTENER" ]
echo 'Android USB setup tests passed.'
