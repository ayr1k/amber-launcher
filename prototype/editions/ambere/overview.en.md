<h1 align="center">AmberE</h1>

<p align="center"><strong>Offline and third-party identities. Your own adventure.</strong></p>

<p align="center">
  <a href="https://github.com/ayr1k/AmberE/releases/tag/v1.8.2-windows-linux"><img src="https://img.shields.io/badge/Windows%20%2B%20Linux-1.8.2-e9b53d?style=flat-square" alt="Windows x64 and Linux x64 1.8.2" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MPL--2.0-527b68?style=flat-square" alt="License" /></a>
  <a href="https://github.com/ayr1k/AmberE/actions/workflows/windows.yml"><img src="https://github.com/ayr1k/AmberE/actions/workflows/windows.yml/badge.svg" alt="Build" /></a>
  <a href="https://amber.ayuki-ayr1k.com/"><img src="https://img.shields.io/badge/website-AMBER-527b68?style=flat-square" alt="Website" /></a>
</p>

<p align="center"><a href="https://amber.ayuki-ayr1k.com/">Website</a> · <a href="https://amber.ayuki-ayr1k.com/#/download?product=ambere">Downloads</a> · <a href="docs/USER-GUIDE.md">User guide</a> · <a href="https://amber.ayuki-ayr1k.com/#/themes">Themes</a> · <a href="docs/zh-CN/README.md">简体中文</a></p>

An independent Minecraft: Java Edition launcher bringing instances, content, themes and server management into one workspace.

## Screenshots

<table>
  <tr><th>Alloy</th><th>Nocturne</th></tr>
  <tr>
    <td width="50%"><a href="docs/images/launcher-alloy.png"><img src="docs/images/launcher-alloy.png" alt="AMBER Alloy theme home screen" width="100%" /></a></td>
    <td width="50%"><a href="docs/images/launcher-nocturne.png"><img src="docs/images/launcher-nocturne.png" alt="AMBER Nocturne theme home screen" width="100%" /></a></td>
  </tr>
</table>

Public AMBER 1.2.1 theme previews use demonstration data. These themes also work with AmberE. Click to enlarge.

## Overview

AmberE is an independent distribution for Minecraft: Java Edition, providing offline and third-party accounts. It is maintained from the shared AMBER codebase under MPL-2.0, with its own application identity, data directory and update repository. It does not offer Microsoft sign-in or include a Microsoft application Client ID.

## 1.8.2 for Windows x64 and Linux x64

On Windows, saving the last-launch time now retries if the instance file is temporarily busy. If the time still cannot be saved, the launcher preserves the existing instance settings and reports the successful game launch.

Regular Windows x64 and Linux x64 releases resume. This release reduces package size, improves startup and downloads, and fits more items in the content list in smaller windows.

Windows and Linux 1.8.2 connect to official CurseForge services for search, details and installation. The launcher respects authors' distribution choices and verifies downloadable files before installing them.

- Offline identities and HTTPS third-party authentication, with system credential protection for saved credentials.
- Isolated game instances; Java and loader installation; mod search, dependencies, updates and bulk management.
- Backups and restore, recoverable content operations, recycle bin, task recovery, favorites and launch history.
- Chinese and English, text-only custom language packs, themes, backgrounds and integrated window controls.
- Separate `%APPDATA%/AmberE` data and updates from `ayr1k/AmberE` only.

## Install and update

Download the [Windows x64 Setup](https://github.com/ayr1k/AmberE/releases/download/v1.8.2-windows-linux/AmberE-1.8.2-Setup-x64.exe) or the [Debian/Ubuntu x64 DEB](https://github.com/ayr1k/AmberE/releases/download/v1.8.2-windows-linux/AmberE-1.8.2-linux-x64.deb). Check the [published SHA-256 checksums](https://github.com/ayr1k/AmberE/releases/download/v1.8.2-windows-linux/SHA256SUMS.txt) before installing. Close the launcher and games and back up important worlds before upgrading.

On Windows and Linux, use **About → Check for updates** in 1.8.1 to get 1.8.2. After verification and confirmation, Windows opens Setup and Linux opens the DEB with the system package manager. If your current version is older than 1.8.1, install the matching 1.8.2 package manually once.

The Windows installer offers Chinese and English and is unsigned. Uninstalling preserves game data.

Offline and third-party identities do not grant Minecraft ownership or official online-service access. Obtain the game legitimately. Third-party providers may have their own requirements. AmberE is not an official Mojang or Microsoft product and does not claim Microsoft API approval.

## Platforms and verification

| Platform | Support | Download |
| --- | --- | --- |
| Windows x64 | Regular releases | [1.8.2 Setup](https://github.com/ayr1k/AmberE/releases/download/v1.8.2-windows-linux/AmberE-1.8.2-Setup-x64.exe) |
| Linux x64 | Regular releases | [1.8.2 Debian / Ubuntu DEB](https://github.com/ayr1k/AmberE/releases/download/v1.8.2-windows-linux/AmberE-1.8.2-linux-x64.deb) |
| macOS | Limited support | [1.7.12 Intel ZIP](https://github.com/ayr1k/AmberE/releases/download/v1.7.12/AmberE-1.7.12-mac-x64.zip) · [1.7.12 Apple Silicon ZIP](https://github.com/ayr1k/AmberE/releases/download/v1.7.12/AmberE-1.7.12-mac-arm64.zip) |
| FreeBSD amd64 | Archived experiment (servers and tools) | [1.7.12 TAR.GZ](https://github.com/ayr1k/AmberE/releases/download/v1.7.12/AmberE-1.7.12-freebsd-x64-experimental.tar.gz) |

See [verification and limits](docs/TESTING.md) and the [platform downloads](https://amber.ayuki-ayr1k.com/#/download?product=ambere). The [release page](https://github.com/ayr1k/AmberE/releases/tag/v1.8.2-windows-linux) includes the source for 1.8.2.

The archived macOS packages are unsigned and not notarized.

## Documentation

[User guide](docs/USER-GUIDE.md) · [Languages](docs/LANGUAGE-PACKS.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md) · [Testing](docs/TESTING.md) · [Build and contribute](CONTRIBUTING.md)

[Rollback guide](docs/ROLLBACK.md) / [回滚说明](docs/zh-CN/ROLLBACK.md)

[Official theme store](https://amber.ayuki-ayr1k.com/#/themes) · [Theme help](docs/THEMES.md) · [Theme format](docs/AMBTHEME-FORMAT.md)

Alloy, Nocturne, Harvest and Verdant are free official themes for AMBER and AmberE 1.2.1 or newer, available separately and not preinstalled.

[Server and connection guide](docs/SERVERS.md) (remote rooms are a testing feature).

## Acknowledgements

This section thanks users whose suggestions have been accepted into the project. It will remain here for future accepted contributions of ideas and feedback.

- **Bilibili user @北目宁游戏 (UID 391446396)** — proposed letting a host select a modded environment and letting players confirm downloading the host's mods after joining the room. This inspired the room client environment synchronization introduced in 1.5.2.
- **Bilibili user @萨拉赫蒙-十恶不赦 (UID 2003495984)** — suggested memory optimization, inspiring the manual launcher-only memory optimization introduced in 1.6.0. Thank you for the idea!
- **Bilibili user @岩熵 (UID 1616300586)** — whose suggestions inspired the broader .minecraft game-library management and related features in 1.7.0, including data-location choices, external-library management and recovery. Thank you for the idea!
