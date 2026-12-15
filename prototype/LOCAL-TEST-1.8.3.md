# 1.8.3 本地测试包 / Local test build

- Windows x64 使用同版别 Setup，Debian／Ubuntu x64 使用同版别 DEB。核对安装包的 SHA-256。
- 用 1.8.2 和此测试版分别启动同一个已安装实例。分开记录从点击到 Java 进程创建的时间，以及从 Java 进程创建到看到主菜单的时间。
- 建议各测一次普通实例和一个模组实例，检查首次启动、连续启动和取消启动。如果测试外部实例，请确认它仍在原目录正常启动。
- Use an existing installed instance for the comparison. Record launcher preparation and Minecraft loading separately. Check that cancelling preparation returns to the launcher.
- PR 测试包使用本地构建通道。正式 CurseForge 直连安装验收使用受保护的发布构建。

## 已测结果 / Measured results

同一台 Windows 电脑，使用实际已安装的 Fabric 游戏与资源文件，每个版本正反顺序交替运行三次。启动器完成原有的文件校验并创建测试 JVM。表格记录的是启动器准备时间的中位数，实际 Minecraft 主菜单加载需要单独测量。

| Minecraft 实例 | 校验文件数 | 1.8.2 | 1.8.3 |
| --- | ---: | ---: | ---: |
| 1.20.1 Fabric | 3,652 | 2.36 s | 0.78 s |
| 1.21.4 Fabric | 4,133 | 2.68 s | 0.75 s |
| 26.3 Fabric | 5,231 | 3.14 s | 0.92 s |

同一批 5,147 个资源文件的外部库路径检查从约 2.20 秒降至 0.30–0.31 秒。这里测量的是路径检查步骤。回归测试覆盖同样大小但内容损坏的文件、缺失文件、保留首个失败文件，以及校验和进程创建前取消启动。
