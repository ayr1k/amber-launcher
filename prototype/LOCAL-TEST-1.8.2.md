# 1.8.2 本地测试包 / Local test build

- 核对 SHA-256。Windows x64 运行对应版别的 Setup，Debian／Ubuntu x64 安装对应版别的 DEB。
- 在隔离数据目录首次打开启动器，再从 1.8.1 升级并确认实例和设置仍可用。
- 在 Windows 启动测试实例，确认应用显示游戏已启动，实例概览显示正确的上次启动时间。
- 如果实例文件暂时被占用，确认释放后能保存时间。持续占用时，已经启动的游戏仍正常运行，原有实例配置和时间保持可读。
- Run the matching build for your edition. Verify a clean startup, an upgrade from 1.8.1 and the launch status and history on Windows. Use test instance data when checking file locks.
- PR 包使用本地通道。正式安装包的受保护验收链接见对应的 GitHub 发行说明。
