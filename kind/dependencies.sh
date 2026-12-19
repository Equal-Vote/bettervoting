#!/usr/bin/env bash
# Sourced by start.sh. Keep system package installation separate from the
# repository-local Kubernetes tools downloaded by the launcher.

has_tool() {
  command -v "$1" >/dev/null 2>&1
}

stdin_is_terminal() {
  [ -t 0 ]
}

openssl_supports_host_check() {
  local help
  help=$(openssl x509 -help 2>&1 || true)
  case "$help" in *-checkhost*) return 0 ;; *) return 1 ;; esac
}

run_as_root() {
  if [ "$(id -u)" = 0 ]; then "$@"; else sudo "$@"; fi
}

run_package_manager() {
  local manager=$1
  shift
  if [ "$manager" != brew ] && [ "$(id -u)" != 0 ]; then
    if ! has_tool sudo; then
      echo 'Installing system packages requires sudo or a root shell.' >&2
      return 1
    fi
  fi
  case "$manager" in
    apt-get)
      run_as_root apt-get update && run_as_root apt-get install -y "$@" ;;
    dnf|yum|zypper)
      run_as_root "$manager" install -y "$@" ;;
    pacman)
      run_as_root pacman -S --needed --noconfirm "$@" ;;
    brew)
      brew install "$@" ;;
  esac
}

ensure_dependencies() {
  local os=$1 tool manager='' package answer
  local -a missing=() packages=()
  # Prefer Homebrew OpenSSL if present: macOS may ship LibreSSL without
  # the hostname verification option required by kind/up.sh.
  if [ "$os" = darwin ] && has_tool brew; then
    local brew_openssl
    brew_openssl=$(brew --prefix openssl@3 2>/dev/null || true)
    if [ -n "$brew_openssl" ] && [ -x "$brew_openssl/bin/openssl" ]; then
      PATH="$brew_openssl/bin:$PATH"
      export PATH
      hash -r
    fi
  fi
  for tool in curl tar python3 git openssl; do
    if ! has_tool "$tool"; then missing+=("$tool"); fi
  done
  if has_tool openssl && ! openssl_supports_host_check; then
    missing+=(openssl)
  fi
  if [ "${#missing[@]}" -eq 0 ]; then return 0; fi

  echo "Missing host dependencies: ${missing[*]}" >&2
  if [ "$os" = darwin ]; then
    if has_tool brew; then manager=brew; fi
  else
    for tool in apt-get dnf yum pacman zypper; do
      if has_tool "$tool"; then manager=$tool; break; fi
    done
  fi
  if [ -z "$manager" ]; then
    echo 'No supported package manager found. Install the missing tools and rerun the script.' >&2
    return 1
  fi

  for tool in "${missing[@]}"; do
    package=$tool
    if [ "$manager" = brew ]; then
      case "$tool" in
        python3) package=python ;;
        tar) package=gnu-tar ;;
        openssl) package=openssl@3 ;;
      esac
    elif [ "$manager" = pacman ] && [ "$tool" = python3 ]; then
      package=python
    fi
    packages+=("$package")
  done

  echo "The script can install these packages using $manager: ${packages[*]}" >&2
  if [ "${INSTALL_MISSING_DEPS:-0}" != 1 ]; then
    if ! stdin_is_terminal; then
      echo 'Run interactively to approve installation, or set INSTALL_MISSING_DEPS=1 to approve it in advance.' >&2
      return 1
    fi
    read -r -p 'Install the missing packages? [y/N] ' answer
    case "$answer" in
      y|Y|yes|YES) ;;
      *) echo 'Installation declined. Install the missing tools and rerun the script.' >&2; return 1 ;;
    esac
  fi

  run_package_manager "$manager" "${packages[@]}" || return 1
  # Homebrew's OpenSSL and GNU tar are keg-only and are not linked by default.
  if [ "$manager" = brew ]; then
    for tool in "${missing[@]}"; do
      case "$tool" in
        openssl) PATH="$(brew --prefix openssl@3)/bin:$PATH" ;;
        tar) PATH="$(brew --prefix gnu-tar)/libexec/gnubin:$PATH" ;;
      esac
    done
    export PATH
    hash -r
  fi
  for tool in "${missing[@]}"; do
    if ! has_tool "$tool"; then
      echo "$tool is still unavailable after installation; check your PATH." >&2
      return 1
    fi
  done
  if ! openssl_supports_host_check; then
    echo 'OpenSSL does not support hostname checks; install OpenSSL 3 and ensure it is on PATH.' >&2
    return 1
  fi
}