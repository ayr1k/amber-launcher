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

  legacy="$tmp/$product-1.8.1-linux-x64.deb"
  repo=amber-launcher
  sha=3916112be72e686cc5f174c7f248a96a2ebd090c2fa3fb94833d99e1e82b725e
  if [[ "$product" == AmberE ]]; then
    repo=AmberE
    sha=9205d63edd20fb46ed5b2f914eeb89b39938b150ac261a5c64459553ed79f01a
  fi
  curl --fail --silent --show-error --location --retry 2 --output "$legacy" "https://github.com/ayr1k/$repo/releases/download/v1.8.1-windows-linux/$(basename "$legacy")"
  printf '%s  %s\n' "$sha" "$legacy" | sha256sum -c
  sudo apt-get install -y --no-install-recommends --allow-downgrades "$legacy"
  [[ "$(dpkg-query -W -f='${Version}' "$launcher")" == '1.8.1' ]]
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
