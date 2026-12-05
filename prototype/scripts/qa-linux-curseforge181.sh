#!/usr/bin/env bash
# SPDX-License-Identifier: MPL-2.0
set -euo pipefail
[[ "$RUNNER_ENVIRONMENT" == github-hosted && "$GITHUB_ACTIONS" == true &&
   "$GITHUB_REPOSITORY" == ayr1k/amber-launcher && "$GITHUB_REF" == refs/heads/main ]]
backup=$(mktemp)
cp /etc/hosts "$backup"
trap 'sudo cp "$backup" /etc/hosts; rm -f "$backup"' EXIT
printf '\n127.0.0.1 amber.ayuki-ayr1k.com ayuki-ayr1k.com ayr1k.github.io\n::1 amber.ayuki-ayr1k.com ayuki-ayr1k.com ayr1k.github.io\n' |
  sudo tee -a /etc/hosts >/dev/null
XDG_CURRENT_DESKTOP=GNOME xvfb-run -a dbus-run-session -- bash -euc '
  printf "amber-ci\n" | gnome-keyring-daemon --unlock --components=secrets >/dev/null
  node scripts/qa-curseforge-mcim180.mjs --protected-direct
'
