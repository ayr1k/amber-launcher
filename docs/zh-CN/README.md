<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../prototype/public/brand/amber-lockup-reverse.svg" />
    <img src="../../prototype/public/brand/amber-lockup.svg" alt="AMBER" width="420" />
  </picture>
</h1>

<p align="center"><strong>你的世界，由你掌握。</strong></p>

<p align="center">
  <a href="https://github.com/ayr1k/amber-launcher/releases/tag/v1.8.2-windows-linux"><img src="https://img.shields.io/badge/Windows%20%2B%20Linux-1.8.2-e9b53d?style=flat-square" alt="Windows x64 and Linux x64 1.8.2" /></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MPL--2.0-527b68?style=flat-square" alt="License" /></a>
  <a href="https://github.com/ayr1k/amber-launcher/actions/workflows/windows.yml"><img src="https://github.com/ayr1k/amber-launcher/actions/workflows/windows.yml/badge.svg" alt="Build" /></a>
  <a href="https://ayr1k.github.io/"><img src="https://img.shields.io/badge/website-AMBER-527b68?style=flat-square" alt="Website" /></a>
</p>

<p align="center"><a href="https://ayr1k.github.io/">官网</a> · <a href="https://ayr1k.github.io/#/download">下载</a> · <a href="USER-GUIDE.md">使用指南</a> · <a href="https://amber.ayuki-ayr1k.com/#/themes">主题商城</a> · <a href="../../README.md">English</a></p>

独立的 Minecraft Java 版启动器，将实例、内容、主题和服务端管理集中在同一工作区。

## 软件截图

<table>
  <tr><th>Alloy</th><th>Nocturne</th></tr>
  <tr>
    <td width="50%"><a href="../../docs/images/launcher-alloy.png"><img src="../../docs/images/launcher-alloy.png" alt="AMBER Alloy theme home screen" width="100%" /></a></td>
    <td width="50%"><a href="../../docs/images/launcher-nocturne.png"><img src="../../docs/images/launcher-nocturne.png" alt="AMBER Nocturne theme home screen" width="100%" /></a></td>
  </tr>
</table>

截图为 AMBER 1.2.1 的 Alloy 和 Nocturne 主题展示，使用演示数据。两款主题也适用于 AmberE。点击可查看大图。

## 项目简介

AMBER 是独立的 Minecraft Java 版启动器，将实例隔离、游戏安装、模组管理、恢复和启动设置集中在同一界面。项目自有源码采用 MPL-2.0。

## 1.8.2 Windows x64 与 Linux x64

Windows 上，实例文件暂时被占用时，启动器会重试保存上次启动时间。如果仍无法保存，会保留现有实例配置，并正确显示游戏已启动。

- Windows 和 Linux 1.8.2 可直接使用 CurseForge 官方服务搜索、查看详情和安装。启动器遵守作者的分发设置，并在安装前校验可分发文件。
- 在**设置 → AmberLink** 安装 Windows 配套程序并开始配对。从 [AmberLink 下载页](https://ayr1k.github.io/#/amberlink)获取正式签名的 Android 应用。
- [社区 SDK 2.0](../../prototype/desktop/plugin-kit/AUTHOR.md)支持独立内容目录与大型插件资源。已有 SDK 1.0、1.1 插件保留原授权和存储。

### 启动器功能

- 一体化标题栏、独立窗口边框设置、窗口位置恢复与重新组织的隐私设置。

- 原生简体中文与英文，即时切换，支持导入纯文本语言包。
- 原版、Quilt、Fabric、Forge、NeoForge、LiteLoader 和 OptiFine 安装及显式兼容检查，实际支持取决于游戏版本和官方文件。
- Modrinth 兼容搜索、分类与排序，依赖选择、模组更新、版本锁定及批量管理。
- 本地模组导入、跨版本清单迁移、内容操作恢复、实例备份与恢复、回收站与受保护的彻底删除。
- 收藏、排序、最近启动、实例检查、安装任务跨重启继续和数据位置迁移。
- 主题、直角或圆角控件、自定义布局、本地背景及启动面板透明度。

## 安装

下载 [Windows x64 Setup](https://github.com/ayr1k/amber-launcher/releases/download/v1.8.2-windows-linux/AMBER-1.8.2-Setup-x64.exe) 或 [Debian／Ubuntu x64 DEB](https://github.com/ayr1k/amber-launcher/releases/download/v1.8.2-windows-linux/AMBER-1.8.2-linux-x64.deb)。安装前请核对[发行页的 SHA-256 校验文件](https://github.com/ayr1k/amber-launcher/releases/download/v1.8.2-windows-linux/SHA256SUMS.txt)。升级前请退出启动器和游戏，并备份重要存档。

Windows 和 Linux 用户可从 1.8.1 的**关于 → 检查更新**升级到 1.8.2。校验并确认后，Windows 打开 Setup，Linux 将 DEB 交给系统软件包管理器。如果当前版本早于 1.8.1，请手动安装一次对应版别和平台的 1.8.2 安装包。

Windows 安装器可选中英文，当前未签名。卸载启动器会保留游戏数据。

## 账号状态

启动时继续验证游戏资格；这不代表 Mojang 或 Microsoft 官方背书。 AMBER 内置公开 Microsoft Client ID，认证失败不会静默切换离线身份。微软及关联的第三方账号在启动时在线验证官方资格；主动创建的已验证离线身份沿用官方 UUID，支持自定义离线名称，资格加密保存，最多缓存七天。这是产品策略，不代表 Mojang 已批准的例外。旧的未验证离线账号不能在主版启动；原有实例和存档仍保留。

第三方账号需单独进行真实服务验收。离线模式不授予游戏所有权或在线服务权限。

## 平台下载与验证范围

| 平台 | 支持状态 | 下载 |
| --- | --- | --- |
| Windows x64 | 常规发布 | [1.8.2 Setup](https://github.com/ayr1k/amber-launcher/releases/download/v1.8.2-windows-linux/AMBER-1.8.2-Setup-x64.exe) |
| Linux x64 | 常规发布 | [1.8.2 Debian / Ubuntu DEB](https://github.com/ayr1k/amber-launcher/releases/download/v1.8.2-windows-linux/AMBER-1.8.2-linux-x64.deb) |
| macOS | 有限支持 | [1.7.12 Intel ZIP](https://github.com/ayr1k/amber-launcher/releases/download/v1.7.12/AMBER-1.7.12-mac-x64.zip) · [1.7.12 Apple Silicon ZIP](https://github.com/ayr1k/amber-launcher/releases/download/v1.7.12/AMBER-1.7.12-mac-arm64.zip) |
| FreeBSD amd64 | 历史实验包（服务端及工具） | [1.7.12 TAR.GZ](https://github.com/ayr1k/amber-launcher/releases/download/v1.7.12/AMBER-1.7.12-freebsd-x64-experimental.tar.gz) |

Linux 1.8.1 已在 Ubuntu 24.04 验证安装、升级及 CurseForge。查看[验收范围](TESTING.md)和[分平台下载页](https://amber.ayuki-ayr1k.com/#/download)。

历史 macOS 包未签名，也未公证。

## 文档

[使用指南](USER-GUIDE.md) · [语言包](LANGUAGE-PACKS.md) · [隐私](PRIVACY.md) · [安全](SECURITY.md) · [更新日志](CHANGELOG.md) · [测试](TESTING.md) · [贡献](CONTRIBUTING.md) · [第三方声明](THIRD-PARTY-NOTICES.md)

AMBER 非 Mojang 或微软官方产品。Minecraft、下载组件及第三方项目保留各自权利与许可。

[回滚说明](ROLLBACK.md)

## 产品系列

| 项目 | 定位 |
| --- | --- |
| [AMBER](https://github.com/ayr1k/amber-launcher) | 日常使用，Microsoft 登录与正版资格验证 |
| [AmberE](https://github.com/ayr1k/AmberE) | 离线和第三方认证；不授予游戏所有权或正版服务器权限 |
| [AmberX](https://github.com/ayr1k/AmberX) | 目标式操作、方案比较与试用体验的实验项目 |

三个项目的数据目录和更新渠道独立。

[官方主题商城](https://amber.ayuki-ayr1k.com/#/themes) · [主题使用帮助](THEMES.md) · [主题格式规范](AMBTHEME-FORMAT.md)

Alloy、Nocturne、Harvest 与 Verdant 均为独立下载的免费官方主题，适用于 AMBER 和 AmberE 1.2.1 及以上版本，不预置在软件内。

[服务端与联机指南](SERVERS.md)（异地房间为测试功能）。

## 鸣谢

本栏目长期用于感谢向项目提出建议且建议被采纳的用户，后续会持续补充。

- **B 站用户 @北目宁游戏（UID 391446396）**：提出“房主选好模组，其他玩家进入房间后确认下载房主模组”的建议，启发了 1.5.2 的房间客户端环境同步功能。感谢提供创意！
- **B 站用户 @萨拉赫蒙-十恶不赦（UID 2003495984）**：提出内存优化建议，启发了 1.6.0 的启动器手动内存整理功能。感谢提供创意！
- **Bilibili 用户 @岩熵（UID 1616300586）** — 其建议启发了 1.7.0 对 .minecraft 游戏库的全面管理支持及相关功能，包括数据位置选择、外部库管理与恢复。感谢提供创意！
