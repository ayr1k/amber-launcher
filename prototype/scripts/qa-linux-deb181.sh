#!/usr/bin/env bash
# SPDX-License-Identifier: MPL-2.0
set -euo pipefail

[[ "${RUNNER_ENVIRONMENT:-}" == github-hosted && "${GITHUB_ACTIONS:-}" == true ]]
version=$(node -p "require('./package.json').version")
packages=$(realpath "releases/$version")
tmp=$(mktemp -d)
(
  cd "$packages"
  sha256sum -c ./*.deb.sha256
)
sudo apt-get update -qq
sudo apt-get install -y --no-install-recommends xvfb xauth dbus-x11 gnome-keyring

smoke() {
  local launcher=$1 storage=$2 log=$3
  mkdir -p "$storage/data"
  if [[ ! -e "$storage/storage.json" ]]; then
    printf '%s\n' '{"schema":1,"path":"'"$storage"'/data","onboarded":true}' > "$storage/storage.json"
  fi
  XDG_CURRENT_DESKTOP=GNOME AMBER_SMOKE_ROOT="$storage" xvfb-run -a dbus-run-session -- bash -euc '
    printf "amber-ci\n" | gnome-keyring-daemon --unlock --components=secrets >/dev/null
    timeout 45s "$1" --smoke-test
  ' smoke "$launcher" | tee "$log"
  grep -F AMBER_DESKTOP_AND_IPC_OK "$log"
  grep -F AMBER_SYSTEM_ENCRYPTION_OK "$log"
}

for product in AMBER AmberE; do
  launcher=${product,,}
  package="$packages/$product-$version-linux-x64.deb"
  [[ "$(dpkg-deb -f "$package" Package)" == "$launcher" ]]
  [[ "$(dpkg-deb -f "$package" Version)" == "$version" ]]
  [[ "$(dpkg-deb -f "$package" Architecture)" == amd64 ]]
  sudo apt-get install -y --no-install-recommends "$package"
  smoke "$launcher" "$tmp/$launcher-fresh" "$tmp/$launcher-fresh.log"

  legacy="$tmp/$product-1.7.12-linux-x64.deb"
  repo=amber-launcher
  sha=7d8d9caf00215b69e5d23e643ff742b7b8a23a9e42472a17c0a88dcaaf138c5f
  if [[ "$product" == AmberE ]]; then
    repo=AmberE
    sha=5aa3bd9fb010e036217db714cb781a426b0d7397556821b4c711787f73cedeb0
  fi
  curl --fail --silent --show-error --location --retry 2 --output "$legacy" "https://github.com/ayr1k/$repo/releases/download/v1.7.12/$(basename "$legacy")"
  printf '%s  %s\n' "$sha" "$legacy" | sha256sum -c
  # The archived 1.7.12 tar uses PAX headers and omits parent entries. Keep
  # its verified files and package metadata in a dpkg-compatible upgrade fixture.
  legacy_tree="$tmp/$launcher-legacy-tree"
  mkdir -p "$legacy_tree"
  dpkg-deb --control "$legacy" "$legacy_tree/DEBIAN"
  dpkg-deb --fsys-tarfile "$legacy" | tar -xpf - --no-same-owner -C "$legacy_tree"
  legacy_fixture="$tmp/$product-1.7.12-linux-x64-fixture.deb"
  dpkg-deb --root-owner-group -Zgzip --build "$legacy_tree" "$legacy_fixture"
  sudo apt-get install -y --no-install-recommends --allow-downgrades "$legacy_fixture"
  [[ "$(dpkg-query -W -f='${Version}' "$launcher")" == '1.7.12' ]]
  storage="$tmp/$launcher-upgrade"
  smoke "$launcher" "$storage" "$tmp/$launcher-legacy.log"
  cp "$storage/storage.json" "$tmp/$launcher-storage.json"
  printf 'legacy-user-data\n' > "$storage/data/upgrade-sentinel"
  sudo apt-get install -y --no-install-recommends "$package"
  [[ "$(dpkg-query -W -f='${Version}' "$launcher")" == "$version" ]]
  cmp "$tmp/$launcher-storage.json" "$storage/storage.json"
  smoke "$launcher" "$storage" "$tmp/$launcher-upgraded.log"
  cmp "$tmp/$launcher-storage.json" "$storage/storage.json"
  grep -Fx legacy-user-data "$storage/data/upgrade-sentinel"
done
