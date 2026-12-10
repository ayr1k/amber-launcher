<h1 align="center">AmberE</h1>

<p align="center"><strong>离线与第三方身份，独立的冒险空间。</strong></p>

<p align="center">
  <a href="https://github.com/ayr1k/AmberE/releases/tag/v1.8.2-windows-linux"><img src="https://img.shields.io/badge/Windows%20%2B%20Linux-1.8.2-e9b53d?style=flat-square" alt="Windows x64 and Linux x64 1.8.2" /></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MPL--2.0-527b68?style=flat-square" alt="License" /></a>
  <a href="https://github.com/ayr1k/AmberE/actions/workflows/windows.yml"><img src="https://github.com/ayr1k/AmberE/actions/workflows/windows.yml/badge.svg" alt="Build" /></a>
  <a href="https://amber.ayuki-ayr1k.com/"><img src="https://img.shields.io/badge/website-AMBER-527b68?style=flat-square" alt="Website" /></a>
</p>

<p align="center"><a href="https://amber.ayuki-ayr1k.com/">官网</a> · <a href="https://amber.ayuki-ayr1k.com/#/download?product=ambere">下载</a> · <a href="USER-GUIDE.md">使用指南</a> · <a href="https://amber.ayuki-ayr1k.com/#/themes">主题商城</a> · <a href="../../README.md">English</a></p>

独立的 Minecraft Java 版启动器，将实例、内容、主题和服务端管理集中在同一工作区。

## 软件截图

<table>
  <tr><th>Alloy</th><th>Nocturne</th></tr>
  <tr>
    <td width="50%"><a href="../../docs/images/launcher-alloy.png"><img src="../../docs/images/launcher-alloy.png" alt="AMBER Alloy theme home screen" width="100%" /></a></td>
    <td width="50%"><a href="../../docs/images/launcher-nocturne.png"><img src="../../docs/images/launcher-nocturne.png" alt="AMBER Nocturne theme home screen" width="100%" /></a></td>
  </tr>
</table>

截图来自公开的 AMBER 1.2.1 主题展示，使用演示数据。主题同样适用于 AmberE。点击可查看大图。

## 项目简介

AmberE 是面向 Minecraft Java 版的独立发行项目，提供离线和第三方账号。基于 AMBER 共用代码维护，采用 MPL-2.0，并使用独立应用身份、数据目录和更新仓库。不提供微软登录，不内置微软应用 Client ID。

## 1.8.2 Windows x64 与 Linux x64

Windows 上，实例文件暂时被占用时，启动器会重试保存上次启动时间。如果仍无法保存，会保留现有实例配置，并正确显示游戏已启动。

恢复 Windows x64 和 Linux x64 常规发布。精简安装包、改善启动和下载，并让内容下载列表在小窗口显示更多条目。

Windows 和 Linux 1.8.2 可直接使用 CurseForge 官方服务搜索、查看详情和安装。启动器遵守作者的分发设置，并在安装前校验可分发文件。

- 离线身份与 HTTPS 第三方认证，保存的凭据由系统密钥库保护。
- 独立游戏实例、Java 与加载器安装、模组搜索、依赖选择、更新和批量管理。
- 备份恢复、内容操作恢复、回收站、任务恢复、收藏与最近启动。
- 中英双语、纯文本自定义语言包、主题、背景与一体化窗口控制。
- 使用独立的 `%APPDATA%/AmberE` 数据目录，更新只来自 `ayr1k/AmberE`。

## 安装与更新

下载 [Windows x64 Setup](https://github.com/ayr1k/AmberE/releases/download/v1.8.2-windows-linux/AmberE-1.8.2-Setup-x64.exe) 或 [Debian／Ubuntu x64 DEB](https://github.com/ayr1k/AmberE/releases/download/v1.8.2-windows-linux/AmberE-1.8.2-linux-x64.deb)。安装前请核对[发行页的 SHA-256 校验文件](https://github.com/ayr1k/AmberE/releases/download/v1.8.2-windows-linux/SHA256SUMS.txt)。升级前请退出启动器和游戏，并备份重要存档。

Windows 和 Linux 用户可从 1.8.1 的**关于 → 检查更新**升级到 1.8.2。校验并确认后，Windows 打开 Setup，Linux 将 DEB 交给系统软件包管理器。如果当前版本早于 1.8.1，请手动安装一次对应版别和平台的 1.8.2 安装包。

Windows 安装器可选中英文，当前未签名。卸载保留游戏数据。

离线和第三方身份不授予游戏所有权或官方在线服务权限，请合法取得游戏；第三方服务可能有自己的要求。AmberE 非 Mojang 或微软官方产品，不宣称已获微软 API 批准。

## 平台下载与验证范围

| 平台 | 支持状态 | 下载 |
| --- | --- | --- |
| Windows x64 | 常规发布 | [1.8.2 Setup](https://github.com/ayr1k/AmberE/releases/download/v1.8.2-windows-linux/AmberE-1.8.2-Setup-x64.exe) |
| Linux x64 | 常规发布 | [1.8.2 Debian / Ubuntu DEB](https://github.com/ayr1k/AmberE/releases/download/v1.8.2-windows-linux/AmberE-1.8.2-linux-x64.deb) |
| macOS | 有限支持 | [1.7.12 Intel ZIP](https://github.com/ayr1k/AmberE/releases/download/v1.7.12/AmberE-1.7.12-mac-x64.zip) · [1.7.12 Apple Silicon ZIP](https://github.com/ayr1k/AmberE/releases/download/v1.7.12/AmberE-1.7.12-mac-arm64.zip) |
| FreeBSD amd64 | 历史实验包（服务端及工具） | [1.7.12 TAR.GZ](https://github.com/ayr1k/AmberE/releases/download/v1.7.12/AmberE-1.7.12-freebsd-x64-experimental.tar.gz) |

查看[验收范围](TESTING.md)和[分平台下载页](https://amber.ayuki-ayr1k.com/#/download?product=ambere)。1.8.2 对应源码可从[发行页](https://github.com/ayr1k/AmberE/releases/tag/v1.8.2-windows-linux)下载。

历史 macOS 包未签名，也未公证。

## 文档

[使用指南](USER-GUIDE.md) · [语言包](LANGUAGE-PACKS.md) · [隐私](PRIVACY.md) · [安全](SECURITY.md) · [更新日志](CHANGELOG.md) · [测试](TESTING.md) · [贡献](CONTRIBUTING.md)

[回滚说明](ROLLBACK.md) / [Rollback guide](../ROLLBACK.md)

[官方主题商城](https://amber.ayuki-ayr1k.com/#/themes) · [主题使用帮助](THEMES.md) · [主题格式规范](AMBTHEME-FORMAT.md)

Alloy、Nocturne、Harvest 与 Verdant 均为独立下载的免费官方主题，适用于 AMBER 和 AmberE 1.2.1 及以上版本，不预置在软件内。

[服务端与联机指南](SERVERS.md)（异地房间为测试功能）。

## 鸣谢

本栏目长期用于感谢向项目提出建议且建议被采纳的用户，后续会持续补充。

- **B 站用户 @北目宁游戏（UID 391446396）**：提出“房主选好模组，其他玩家进入房间后确认下载房主模组”的建议，启发了 1.5.2 的房间客户端环境同步功能。感谢提供创意！
- **B 站用户 @萨拉赫蒙-十恶不赦（UID 2003495984）**：提出内存优化建议，启发了 1.6.0 的启动器手动内存整理功能。感谢提供创意！
- **Bilibili 用户 @岩熵（UID 1616300586）** — 其建议启发了 1.7.0 对 .minecraft 游戏库的全面管理支持及相关功能，包括数据位置选择、外部库管理与恢复。感谢提供创意！
