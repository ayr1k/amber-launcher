# AMBER 1.8.0 正式构建与上线验收

## 已验证的基线

- 启动器 main `c8197eb269a45f36b782cbe0ac5cebc66eb4b1b4` 合入 #31。已验收的 `d73ba8ba` 托管 Windows 验证覆盖双版搜索、详情、选择版本、实际安装、事务回执、启用条目、大小和 SHA-1，使用离线 fixture。
- 真实 AppleSkin `248787/7854442` 的上游运行 [46934981016](https://github.com/ayr1k/amber-launcher/actions/runs/46934981016) 使用 `ubuntu-24.04`，覆盖 API、作者许可、下载交接和校验。此项已有结果。
- 该 main 基线固定 `https://amber-relay.invalid/api/curseforge/v1/`，正式构建会拒绝它。正式生产挂载、精确 HTTPS 地址及对应供应商批准记录尚待确认。
- 官网 #3 集成候选为 `7f0de8162284a1e96d684eb8b523446c476b49f1`，其启动器目录仍指向 AMBER 和 AmberE `1.7.12`。可先审阅并批准其中 AmberLink 镜像及下载页，再单独推进启动器下载目录。

## 正式 HTTPS 服务验收

1. 从已有授权记录核对精确 HTTPS 根 URL、允许的出口、受众、地区、上游查询和 CDN 文件交付、配额及负责账号。记录非秘密引用。仓库里的暂存回环监听器和官网 npm 构建代理不具备生产 CurseForge 服务授权。
2. 在获批主机和出口将 `prototype/worker/curseforge180.mjs` 的现有 handler 与 CDN adapter 接到精确 HTTPS 路径。授权由已验证的 ingress 身份和地区信号决定，只在服务运行环境绑定获准凭据。关闭代理和应用缓存，设置供应商配额与关闭开关。验证路由范围、作者明确许可及匿名 CDN 第二跳的隔离。日志只留时间、阶段、状态和额度，不收集凭据、原始签名 URL 或内容数据。
3. 从获准的正常客户端入口检查 TLS 和精确主机/路径，核对搜索、详情、版本列表和确切文件 ID。用获准且允许第三方分发的文件验证流式交付和字节摘要。按已审阅的拒绝样本确认作者不允许时无交付，并在独立环境确认关闭开关。记录具体证据。正式 Windows 包验收仍按下节执行。
4. 在独立审阅变更里将精确授权 URL 同时固定到产品和服务。把原 `.invalid` 预览配置留在测试边界，避免 fixture 或 PR CI 接触生产。记录该次合并后的完整 `REVIEWED_RELEASE_SHA`，作为最终发行来源。

当前的可复用实网记录只覆盖上述 Ubuntu 上游任务。先查既有授权里是否明示覆盖 `windows-latest` 实际出口，或已有获准的 Windows runner/测试网络。待证据齐全才按现有 `amber-curseforge-staging` 门禁调度 Windows 实测。不要用暂存凭据检查出口权限，也不要把它带到生产。若既有范围无法覆盖，只推进离线与正式服务准备。

## 双版正式构建和安装

1. 确认 `amber-release-build` 环境限定原仓 `main`、有维护者审核且无绕过；设置两项非秘密变量 `AMBER_CURSEFORGE_APPROVED_API_BASE` 与 `AMBER_CURSEFORGE_PROVIDER_APPROVAL_ID`。这是发行配置，不是上游审批。维护者在 [正式只构建工作流](https://github.com/ayr1k/amber-launcher/actions/workflows/release-verify.yml) 选择 `main`，输入同一个完整 `REVIEWED_RELEASE_SHA`，`public_channel=true`。工作流从固定干净源构建双版全平台及源码归档，仅存 Actions artifact。已经运行的 [合并后验证构建](https://github.com/ayr1k/amber-launcher/actions/runs/46965359691) 属本地渠道。
2. 核对 `build-inventory.json` 的版本 `1.8.0`、准确 `sourceSha`、`channel=public`、`scope=all-platforms`；逐文件对照 SHA-256、大小和来源，核对两个产品平台集合、源码归档和双语说明。检查归档仅带审批引用与固定地址，客户端 API Key 文件和服务凭据均不能进入包。
3. 用两套干净 Windows 环境分别安装归档内的 AMBER、AmberE EXE。打开实际内容页走 CurseForge 搜索、详情、版本与下载。确认任务成功、安装事务提交、已安装列表中精确 `projectId`/`versionId` 条目已启用、落盘长度与上游摘要一致。同时从设置页核对 Link 安装入口和 Android 二维码。记录发布 SHA、两个 EXE 的 SHA-256、项目和文件 ID、结果及生产 HTTPS 来源。验收使用正式归档字节和正常入口。
4. 按 [官网汇总校验入口](https://github.com/ayr1k/ayr1k.github.io/blob/7f0de8162284a1e96d684eb8b523446c476b49f1/ops/RELEASE-SOP.md) 从锁定三仓来源复验清单。若现有同版本发行摘要与预期不一致，停止发行并保留现有资产。

## 官网和镜像上线次序

1. 在已授权的受控服务用 `amberlink-mirror-github` 的只读绑定运行现有正式 Release 预检。兼容清单 SHA-256 固定为 `904b440dbf2436f0a7dbfa4394ff5a3a038df121f15db3bbaafbb7d30f062754`。同一 APK 保留原正式证书；EXE 以既有 SHA-256 为准，Authenticode 为 `NotSigned`。清理 dry-run 只在同期独立快照上执行。
2. 核对已获批的生产网站分支、同步服务版本、活动及回滚指针、可用空间、未完成同步，以及快照回滚路径。单独批准 Link 镜像/下载页上线。官网 #3 仍保留启动器 1.7.12 下载目录。Pages 与同步 timer 跟随 `main`，合并前确认此阶段确实是获批的切换；若批准只涵盖 Link，先审阅最小 Link 展示与镜像阶段。
3. 用无需 GitHub 登录的客户端验证官网 `/mirror/v1/index.json`、精确 `AmberLink` 1.8.0 条目、`compatibility.json` 和 EXE/APK 的匿名下载、大小、SHA-256、APK 正式签名及手机扫码路径。对照独立域名和 Pages。Link 镜像及入口就绪、HTTPS CurseForge 正式归档验收通过后才按授权发布双版正式 Release。
4. 双版的对应正式 Release 都校验通过后，再单独把官网启动器目录切到这两个版本，核对 Pages、独立域名、实际下载和回滚预案。清理在实站引用与快照预演获准后另行启用。保留最近五个已验证正式版、线上/回滚/同步保护和至少 24 小时隔离。

当前有 GitHub 仓库与 CI 读取入口，没有可确认的腾讯云授权运维会话，也未核实生产 `LoadCredential` 绑定或可复用的获准 HTTPS CurseForge 服务。已识别的自主管理工作均可基于这份清单继续。
