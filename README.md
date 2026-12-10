<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="prototype/public/brand/amber-lockup-reverse.svg" />
    <img src="prototype/public/brand/amber-lockup.svg" alt="AMBER" width="420" />
  </picture>
</h1>

<p align="center"><strong>Your world. Your way.</strong></p>

<p align="center">
  <a href="https://github.com/ayr1k/amber-launcher/releases/tag/v1.8.2-windows-linux"><img src="https://img.shields.io/badge/Windows%20%2B%20Linux-1.8.2-e9b53d?style=flat-square" alt="Windows x64 and Linux x64 1.8.2" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MPL--2.0-527b68?style=flat-square" alt="License" /></a>
  <a href="https://github.com/ayr1k/amber-launcher/actions/workflows/windows.yml"><img src="https://github.com/ayr1k/amber-launcher/actions/workflows/windows.yml/badge.svg" alt="Build" /></a>
  <a href="https://ayr1k.github.io/"><img src="https://img.shields.io/badge/website-AMBER-527b68?style=flat-square" alt="Website" /></a>
</p>

<p align="center"><a href="https://ayr1k.github.io/">Website</a> · <a href="https://ayr1k.github.io/#/download">Downloads</a> · <a href="docs/USER-GUIDE.md">User guide</a> · <a href="https://amber.ayuki-ayr1k.com/#/themes">Themes</a> · <a href="docs/zh-CN/README.md">简体中文</a></p>

An independent Minecraft: Java Edition launcher bringing instances, content, themes and server management into one workspace.

## Screenshots

<table>
  <tr><th>Alloy</th><th>Nocturne</th></tr>
  <tr>
    <td width="50%"><a href="docs/images/launcher-alloy.png"><img src="docs/images/launcher-alloy.png" alt="AMBER Alloy theme home screen" width="100%" /></a></td>
    <td width="50%"><a href="docs/images/launcher-nocturne.png"><img src="docs/images/launcher-nocturne.png" alt="AMBER Nocturne theme home screen" width="100%" /></a></td>
  </tr>
</table>

These screenshots show the Alloy and Nocturne themes in AMBER 1.2.1 with demonstration data. The same themes work with AmberE. Click to enlarge.

## Overview

AMBER is an independent launcher for Minecraft: Java Edition. It keeps game instances separate and brings installation, mod management, recovery and launch settings into one workspace. Project-owned source is licensed under MPL-2.0.

## 1.8.2 for Windows x64 and Linux x64

On Windows, saving the last-launch time now retries if the instance file is temporarily busy. If the time still cannot be saved, the launcher preserves the existing instance settings and reports the successful game launch.

- Windows and Linux 1.8.2 connect to official CurseForge services for search, details and installation. The launcher respects authors' distribution choices and verifies downloadable files before installing them.
- Use **Settings → AmberLink** to install the Windows companion and start pairing. Get the signed Android app from the [AmberLink download page](https://ayr1k.github.io/#/amberlink).
- [Community SDK 2.0](prototype/desktop/plugin-kit/AUTHOR.md) supports independent content catalogues and large plugin assets. Existing SDK 1.0 and 1.1 plugins keep their permissions and storage.

### Launcher features

- Integrated title bar, independent window corners, remembered window placement and reorganized privacy settings.

- Native Simplified Chinese and English, with instant language switching and importable text-only language packs.
- Vanilla, Quilt, Fabric, Forge, NeoForge, LiteLoader and OptiFine workflows with explicit compatibility checks. Support depends on the game version and official artifacts.
- Compatible Modrinth search, categories and sorting; selectable dependencies; mod updates, version locks and bulk content management.
- Local mod import, cross-version mod-list migration, content recovery history, instance backup and restore, recycle bin and guarded permanent deletion.
- Favorites, sorting, recent launches, instance checks, restart-resumable installation plans and data-location migration.
- Themes, square or rounded controls, custom layout, local backgrounds and adjustable launch-panel opacity.

## Install

Download the [Windows x64 Setup](https://github.com/ayr1k/amber-launcher/releases/download/v1.8.2-windows-linux/AMBER-1.8.2-Setup-x64.exe) or the [Debian/Ubuntu x64 DEB](https://github.com/ayr1k/amber-launcher/releases/download/v1.8.2-windows-linux/AMBER-1.8.2-linux-x64.deb). Check the [published SHA-256 checksums](https://github.com/ayr1k/amber-launcher/releases/download/v1.8.2-windows-linux/SHA256SUMS.txt) before installing. Close the launcher and games and back up important worlds before upgrading.

On Windows and Linux, use **About → Check for updates** in 1.8.1 to get 1.8.2. After verification and confirmation, Windows opens Setup and Linux opens the DEB with the system package manager. If your current version is older than 1.8.1, install the matching 1.8.2 package manually once.

The Windows Setup offers Chinese and English and is unsigned. Uninstalling the launcher preserves game data.

## Account status

Minecraft API access for AMBER has been approved. Launch continues to verify eligibility. Approval is not an endorsement by Mojang or Microsoft. AMBER includes its public Microsoft Client ID. Login failure never silently switches to offline mode. AMBER requires online official eligibility verification for Microsoft and linked third-party launches. Explicitly created verified offline identities retain the official UUID, with an editable offline name with a maximum seven-day encrypted eligibility cache; this is a product policy, not a Mojang-approved exception. Legacy unverified offline accounts cannot launch in AMBER. Existing game instances and saves are preserved.

Third-party services require separate live validation. Offline mode does not grant Minecraft ownership or online-service access.

## Platforms and verification

| Platform | Support | Download |
| --- | --- | --- |
| Windows x64 | Regular releases | [1.8.2 Setup](https://github.com/ayr1k/amber-launcher/releases/download/v1.8.2-windows-linux/AMBER-1.8.2-Setup-x64.exe) |
| Linux x64 | Regular releases | [1.8.2 Debian / Ubuntu DEB](https://github.com/ayr1k/amber-launcher/releases/download/v1.8.2-windows-linux/AMBER-1.8.2-linux-x64.deb) |
| macOS | Limited support | [1.7.12 Intel ZIP](https://github.com/ayr1k/amber-launcher/releases/download/v1.7.12/AMBER-1.7.12-mac-x64.zip) · [1.7.12 Apple Silicon ZIP](https://github.com/ayr1k/amber-launcher/releases/download/v1.7.12/AMBER-1.7.12-mac-arm64.zip) |
| FreeBSD amd64 | Archived experiment (servers and tools) | [1.7.12 TAR.GZ](https://github.com/ayr1k/amber-launcher/releases/download/v1.7.12/AMBER-1.7.12-freebsd-x64-experimental.tar.gz) |

Linux 1.8.1 was verified on Ubuntu 24.04 for installation, upgrade and CurseForge. See [verification and limits](docs/TESTING.md) and the [platform downloads](https://amber.ayuki-ayr1k.com/#/download).

The archived macOS packages are unsigned and not notarized.

## Documentation

- [User guide](docs/USER-GUIDE.md) / [使用指南](docs/zh-CN/USER-GUIDE.md)
- [Language packs](docs/LANGUAGE-PACKS.md) / [语言包制作](docs/zh-CN/LANGUAGE-PACKS.md)
- [Privacy](PRIVACY.md) / [隐私说明](docs/zh-CN/PRIVACY.md)
- [Security policy](SECURITY.md) / [安全政策](docs/zh-CN/SECURITY.md)
- [Release notes](CHANGELOG.md) / [更新日志](docs/zh-CN/CHANGELOG.md)
- [Testing and limitations](docs/TESTING.md) / [测试与限制](docs/zh-CN/TESTING.md)
- [Build and contribute](CONTRIBUTING.md) / [构建与贡献](docs/zh-CN/CONTRIBUTING.md)
- [Third-party notices](prototype/THIRD_PARTY_NOTICES.md) / [第三方声明](docs/zh-CN/THIRD-PARTY-NOTICES.md)

AMBER is not an official Mojang or Microsoft product. Minecraft, downloaded components and third-party projects retain their respective rights and licenses.

[Rollback guide](docs/ROLLBACK.md) / [回滚说明](docs/zh-CN/ROLLBACK.md)

## Product family

| Project | Purpose |
| --- | --- |
| [AMBER](https://github.com/ayr1k/amber-launcher) | Everyday use with Microsoft sign-in and eligibility verification |
| [AmberE](https://github.com/ayr1k/AmberE) | Offline and third-party identities; does not grant game ownership or authenticated server access |
| [AmberX](https://github.com/ayr1k/AmberX) | Experimental goal-based workflows, comparison and trials |

Each project uses separate data and update channels.

[Official theme store](https://amber.ayuki-ayr1k.com/#/themes) · [Theme help](docs/THEMES.md) · [Theme format](docs/AMBTHEME-FORMAT.md)

Alloy, Nocturne, Harvest and Verdant are free official themes for AMBER and AmberE 1.2.1 or newer, available separately and not preinstalled.

[Server and connection guide](docs/SERVERS.md) (remote rooms are a testing feature).

## Acknowledgements

This section thanks users whose suggestions have been accepted into the project. It will remain here for future accepted contributions of ideas and feedback.

- **Bilibili user @北目宁游戏 (UID 391446396)** — proposed letting a host select a modded environment and letting players confirm downloading the host's mods after joining the room. This inspired the room client environment synchronization introduced in 1.5.2.
- **Bilibili user @萨拉赫蒙-十恶不赦 (UID 2003495984)** — suggested memory optimization, inspiring the manual launcher-only memory optimization introduced in 1.6.0. Thank you for the idea!
- **Bilibili user @岩熵 (UID 1616300586)** — whose suggestions inspired the broader .minecraft game-library management and related features in 1.7.0, including data-location choices, external-library management and recovery. Thank you for the idea!

## Release preparation
See [fixed-source verify-only builds](docs/RELEASE-BUILD.md). Building does not publish a release.
