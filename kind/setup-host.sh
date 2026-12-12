#!/usr/bin/env bash
set -euo pipefail

case "$(uname -s)" in
  MINGW*|MSYS*)
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w "$PWD/kind/setup-windows-host.ps1")"
    TRUST_STORES="${TRUST_STORES:-system,nss}" mkcert -install
    exit 0
    ;;
esac

names=(bettervoting.local auth.bettervoting.local prod.bettervoting.local mail.bettervoting.local)
missing=()
for name in "${names[@]}"; do
  result=$(awk -v name="$name" '
    { sub(/#.*/, ""); for (i = 2; i <= NF; i++) if ($i == name) {
        if ($1 == "127.0.0.1") found = 1; else conflict = 1
      }
    }
    END { if (conflict) print "conflict"; else if (found) print "found"; else print "missing" }
  ' /etc/hosts)
  if [ "$result" = conflict ]; then
    echo "Conflicting /etc/hosts entry for $name; resolve it before continuing." >&2
    exit 1
  elif [ "$result" = missing ]; then
    missing+=("$name")
  fi
done
if [ "${#missing[@]}" -gt 0 ]; then
  echo 'Adding local BetterVoting hostnames to /etc/hosts (sudo may prompt).'
  { printf '\n127.0.0.1'; printf ' %s' "${missing[@]}"; printf '\n'; } | sudo tee -a /etc/hosts >/dev/null
fi
mkcert -install
if grep -qi microsoft /proc/version 2>/dev/null; then
  if command -v certutil.exe >/dev/null && command -v wslpath >/dev/null; then
    echo 'Trusting the mkcert public CA in the current Windows user account.'
    certutil.exe -user -addstore Root "$(wslpath -w "$(mkcert -CAROOT)/rootCA.pem")"
  else
    echo 'Windows certificate tools are unavailable from WSL; see kind/README.md for manual trust setup.' >&2
  fi
  echo 'Windows browsers also need Windows hosts entries; see kind/README.md.'
fi
