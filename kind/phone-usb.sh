#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
if [ "$#" -ne 1 ]; then
  echo 'Usage: bash ./phone-usb.sh <your-computer-LAN-IPv4-address>' >&2
  exit 1
fi
if ! command -v adb >/dev/null 2>&1; then
  echo 'Android Debug Bridge (adb) is missing. Install Android SDK Platform-Tools and add it to PATH.' >&2
  exit 1
fi
if ! state=$(adb get-state | tr -d '\r') || [ "$state" != device ]; then
  echo 'Connect and unlock one Android device, enable USB debugging, and approve its authorization prompt. For multiple devices, set ANDROID_SERIAL.' >&2
  exit 1
fi

source kind/local-tls.sh
ca_root=$(mkcert_caroot)
if [ ! -f "$ca_root/rootCA.pem" ]; then
  echo 'Local public CA is missing. Run ./start.sh first.' >&2
  exit 1
fi

temporary=$(mktemp -d)
filename="bettervoting-ca-$(basename "$temporary").crt"
trap 'rm -f "$temporary/$filename"; rmdir "$temporary"' EXIT
cp "$ca_root/rootCA.pem" "$temporary/$filename"
local_file="$temporary/$filename"
case "$(uname -s)" in
  MINGW*|MSYS*) local_file=$(cygpath -w "$local_file") ;;
esac
MSYS_NO_PATHCONV=1 adb push "$local_file" "/sdcard/Download/$filename"
rm -f "$temporary/$filename"
rmdir "$temporary"
trap - EXIT

echo "Public CA copied to Downloads/$filename on the phone."
echo 'On the phone, install it under Security > Encryption & credentials > Install a certificate > CA certificate.'
echo 'The exact settings names vary by Android version. Never install or transfer rootCA-key.pem.'
echo 'Installing a CA allows it to authenticate other sites too; remove it when no longer needed.'
adb shell am start -a android.settings.SECURITY_SETTINGS
echo 'After installing the CA, press Enter to start phone access, or Ctrl+C to cancel.'
if ! read -r; then
  echo 'Phone setup stopped before starting the listener.' >&2
  exit 1
fi
exec bash kind/phone.sh "$1"
