#!/usr/bin/env bash
mkcert_caroot() {
  local root
  root=$(mkcert -CAROOT | tr -d '\r')
  case "$(uname -s)" in
    MINGW*|MSYS*) cygpath -u "$root" ;;
    *) printf '%s\n' "$root" ;;
  esac
}

local_curl() {
  case "$(uname -s)" in
    MINGW*|MSYS*) curl --ssl-revoke-best-effort "$@" ;;
    *) curl "$@" ;;
  esac
}
