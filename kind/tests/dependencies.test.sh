#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source kind/dependencies.sh

fail() { echo "FAIL: $*" >&2; exit 1; }

# Simulate package installation without changing the host system.
(
  installed=0
  has_tool() {
    case "$1" in
      git|python3) [ "$installed" = 1 ] ;;
      apt-get|curl|tar|openssl) return 0 ;;
      *) return 1 ;;
    esac
  }
  run_package_manager() {
    [ "$*" = 'apt-get python3 git' ] || fail "incorrect packages: $*"
    installed=1
  }
  INSTALL_MISSING_DEPS=1 ensure_dependencies linux
  [ "$installed" = 1 ] || fail 'missing packages were not installed'
)

(
  has_tool() { case "$1" in curl|tar|python3|git|openssl) return 0 ;; *) return 1 ;; esac; }
  run_package_manager() { fail 'installer ran with no missing tools'; }
  ensure_dependencies linux
)

(
  has_tool() { case "$1" in git) return 1 ;; *) return 0 ;; esac; }
  stdin_is_terminal() { return 1; }
  run_package_manager() { fail 'installer ran without approval'; }
  if ensure_dependencies linux </dev/null; then fail 'noninteractive installation was not rejected'; fi
)

(
  has_tool() { case "$1" in git) return 1 ;; *) return 0 ;; esac; }
  stdin_is_terminal() { return 0; }
  run_package_manager() { fail 'installer ran after the user declined'; }
  if ensure_dependencies linux <<<'n'; then fail 'declining installation was not respected'; fi
)

(
  installed=0
  has_tool() { case "$1" in git) [ "$installed" = 1 ] ;; *) return 0 ;; esac; }
  stdin_is_terminal() { return 0; }
  run_package_manager() { [ "$*" = 'apt-get git' ] || fail "incorrect packages: $*"; installed=1; }
  ensure_dependencies linux <<<'y'
  [ "$installed" = 1 ] || fail 'approved installation did not run'
)

(
  has_tool() { case "$1" in git) return 1 ;; apt-get|dnf|yum|pacman|zypper) return 1 ;; *) return 0 ;; esac; }
  if INSTALL_MISSING_DEPS=1 ensure_dependencies linux; then fail 'missing package manager was not rejected'; fi
)

(
  has_tool() { case "$1" in python3) return 1 ;; brew|curl|tar|git|openssl) return 0 ;; *) return 1 ;; esac; }
  brew() { [ "$1" = --prefix ] && echo /nonexistent; }
  run_package_manager() { [ "$*" = 'brew python' ] || fail "incorrect Homebrew package: $*"; return 42; }
  if INSTALL_MISSING_DEPS=1 ensure_dependencies darwin; then fail 'installer failure was not propagated'; fi
)

echo 'Dependency bootstrap tests passed.'