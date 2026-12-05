# AMBER / AmberE Community SDK · 社区插件开发规范

AMBER / AmberE 社区插件 SDK 2.0 参考（随 Windows 1.8.0 发布）
manifest.sdk 使用 {"min":2,"max":2}。旧插件继续使用 SDK 1.0/1.1 的接口、私有存储和原有授权。
扩展点 home、navigation 分别在启动页和导航显示已启用插件的命令。用 amber.commands.register(extensionId, handler) 注册。content 将插件目录接入内容下载页。
content.provide → amber.content.publish(extensionId,[{projectId,title}])。支持 Modrinth 项目 ID 和 cf-数字 的 CurseForge 项目。由用户选择版本、预览依赖并确认安装，任务归入现有任务中心。
tasks.create → await amber.background.start(title) 返回本插件的任务 ID。update(id,percent) 的进度为 0–100 的整数；完成时调用 finish(id)。监听 amber.on('tasks.cancelled',({id})=>...) 停止本地工作。每个运行中的插件最多四项。
plugins.message → amber.plugins.send(targetPluginId,body)。接收方也须授权并已运行，通过 amber.on('plugins.message',({from,body})=>...) 接收。发送者身份由宿主提供。消息最多 8192 字节。
assets.read → amber.assets.read(offset,length) 返回离线 bulk.bin 的 Base64 数据，每次最多 24576 字节。作者可将大型数据随包发行。
使用 amber.has 检查权限，处理拒绝和撤权异常。使用 amber.storage.get/set 读写本插件数据。安全启动沿用 --no-plugins。
离线开发：从 SDK 文件夹复制 examples/community-catalog 或 examples/anvil-order，在开发者模式中载入源码并手动重载。node package.mjs pack 源码目录 输出.amberplugin；node package.mjs check 输出.amberplugin。导入后启用并授权。
离线容量样例：复制 examples/offline-atlas，运行 node generate-atlas.mjs 副本路径 生成 64 MiB 的 bulk.bin，再执行 pack 和 check。插件按页读取资源。

AMBER / AmberE community SDK 2.0 reference (Windows 1.8.0)
Declare manifest.sdk as {"min":2,"max":2}. Existing 1.0/1.1 plugins keep their original API, private storage and grants.
Use home and navigation to mount commands on the launch page and primary navigation. Register each with amber.commands.register(extensionId, handler). A content extension supplies a catalogue in Downloads.
content.provide → amber.content.publish(extensionId,[{projectId,title}]). Use a Modrinth project ID or cf- followed by a numeric CurseForge ID. The user selects a compatible version, reviews dependencies and confirms installation through the usual task centre.
tasks.create → await amber.background.start(title) returns an owned task ID. Call update(id,percent) with an integer from 0 to 100 and finish(id) on completion. Listen to amber.on('tasks.cancelled',({id})=>...) to stop work. Limit four active tasks per plugin.
plugins.message → amber.plugins.send(targetPluginId,body). Both peers must be running and grant messaging. Receive amber.on('plugins.message',({from,body})=>...). The host verifies sender identity. Limit 8192 bytes.
assets.read → amber.assets.read(offset,length) reads up to 24576 bytes of the bundled bulk.bin as Base64. Check amber.has before using optional capabilities, handle revocation errors, and use amber.storage.get/set for private data. Start the launcher with --no-plugins for safe mode.
Copy examples/community-catalog or examples/anvil-order and load the folder in Developer mode. Reload after editing. Run node package.mjs pack SOURCE OUTPUT.amberplugin and node package.mjs check OUTPUT.amberplugin. Import, enable and grant access.
For the offline atlas copy examples/offline-atlas and run node generate-atlas.mjs COPY to create a 64 MiB bulk.bin before packing. The plugin reads one page at a time.


Build a standalone plugin in its own folder or repository. Deliver the complete source and an installable .amberplugin. Community extensions are an additional distribution path. Each launcher edition keeps separate installations, permissions, and data.

请在独立文件夹或仓库开发，交付完整源码和可安装的 .amberplugin。社区作者可自行选择发布渠道。AMBER 与 AmberE 分别管理插件及授权。SDK 1 支持两版的默认受管实例库。

## Project and installation · 结构和安装

Copy template/ to a writable folder called my-plugin. Edit manifest.json and main.js. The entry is a classic JavaScript script with standard arrays, classes, async functions and promises. Bundle pure JS dependencies or compile TypeScript to a single IIFE locally before packaging. Keep project sources and dependency development directories outside the installable folder. Optional local JSON, text and raster assets live beside the entry. Use amber.assetText for local text and img.asset for images.

复制 template/ 至可写目录 my-plugin，修改 manifest.json 和 main.js。支持标准 JS 业务逻辑。将 TypeScript 和纯 JS 依赖预先编译到一个经典脚本。打包输入仅包含入口、静态资源及清单，开发依赖和原始 TS 可单独随源码交付。参考 sdk.d.ts、manifest.schema.json 及 examples/。

For a TypeScript project with a locally installed esbuild, run `esbuild src/index.ts --bundle --platform=neutral --format=iife --outfile=my-plugin/main.js`. Only bundle dependencies that work without Node or a browser DOM.

With Node 24, run these commands from the SDK directory. No installation or network is required.
使用 Node 24 在本 SDK 目录执行，支持离线使用。输出文件名须尚未存在。

    node package.mjs pack my-plugin my-plugin.amberplugin
    node package.mjs check my-plugin.amberplugin

Settings → Developer mode → Allow community plugins → Import local package. Inspect source and permissions, select individual grants, then Enable. For development choose Load source folder. Edit the original, click Reload source, review grants and Enable. Close the plugin window to hide its UI. Disable, revoke or turn off developer mode to stop execution. Use --no-plugins when recovering. Uninstall deletes the private data. Rollback exchanges the current and previous package and requires fresh consent.

设置 → 开发者模式 → 允许社区插件 → 导入本地插件。选定各项权限后启用。调试可载入开发文件夹，修改源码后手动重载、复核授权并启用。页面有错误日志，关闭插件窗口只隐藏界面。停用、撤权或关闭总开关即可停止。--no-plugins 提供安全启动。卸载删除插件数据，回滚恢复上一版并重新授权。

## Contract · 扩展约定

Manifest fields are id, name, version, entry, sdk {min,max}, permissions, domains and extensions [{id,point,title}]. Each declared command must register its own handler. With Developer mode enabled, the Plugins item in the main menu lists every installed plugin. Enabled plugins expose tool, command, settings and instance actions there. Choose a default-library instance for instance actions. The managed instance menu also provides context shortcuts, and settings panels remain accessible from Developer mode. Handlers may render any supported DOM tree, collect search input and implement multi-step state machines. Text is literal. Buttons emit action on click; inputs emit on change (including blur or Enter). The SDK runs outside the browser JavaScript world. Standard DOM globals are unavailable.

清单声明入口、SDK 范围、权限、域名及扩展点。通过 amber.commands.register 实现自己的命令逻辑。开启开发者模式后，主菜单「插件」列出全部已安装插件。已启用插件的 tool、command、settings 和 instance 操作均可从这里打开。实例操作需先选择默认受管库中的实例，实例菜单也保留快捷操作。插件设置面板也可从开发者模式进入。布局支持嵌套元素、表格、输入框、进度图及本地图像，类型见 sdk.d.ts。按钮点击和文本提交产生 action 事件。样式接受 display、gridTemplateColumns、gap、padding、margin、alignItems、justifyContent、flexDirection、flexWrap、alignSelf、backgroundColor、color、fontSize、fontWeight、textAlign、border、borderRadius、width、maxWidth、height、overflow。SDK 通过 render 构造界面，业务逻辑在隔离引擎执行。

The host evaluates the entry once per activation, then sends activate. Register synchronously at top level. on returns an unsubscribe function. game.start and game.stop carry only the default library instance ID, session ID and ISO time. Disabled plugins miss events and receive no replay. On live revocation, permissions delivers the updated grant list, and pending calls reject. Keep important state in private storage. Lifecycle termination is immediate and does not wait for a shutdown callback.

入口在每次启用时执行一次，同步注册命令及订阅后收到 activate。on 返回取消订阅函数。game.start / game.stop 携带默认库实例 ID、会话 ID 与 ISO 时间。离线期间不补发事件。重要状态及时保存，停用时立即终止。

| Grant | API and scope / 能力与范围 |
|---|---|
| libraries.read | libraries() · 默认受管库名称和类型 / default managed library metadata |
| instances.read | instances() · 最多 500 个默认库实例 / up to 500 managed instances |
| tasks.read | tasks() · 最近 150 个任务及进度 / latest 150 tasks |
| game.events | game.start, game.stop · 默认受管库 / default library only |
| instances.launch | launch(id) · 宿主展示对象并确认，沿用启动器账号策略 / confirmed launcher operation |
| storage | storage.get/set · JSON per plugin and edition / 按插件及版本产品独立存储 |
| notify | notify(text) · 带插件名的桌面通知 / attributed OS notification |
| files.read | files.readText() · 用户逐次选择文本文件 / user picks a text file per call |
| files.write | files.saveText(text) · 用户逐次选择新 txt/csv / user picks a new text export |
| domains | https(url) · 每个域名单独授权，只读 GET / grant each exact public HTTPS hostname |

Use amber.has("https:example.org") or the permission name to detect granted capabilities. Catch rejected promises and show the actual refusal, revocation, timeout or size limit to the user. Never fall back to another permission. File and network responses are capped at 32 KiB. Calls are limited to four in flight and 32 per second. Network requests have a 30 s total budget and 12/minute allowance. Only public IPv4 TLS endpoints with default port and direct successful responses are supported. No cookies, token, redirects or custom headers. Errors use ordinary Error.message.

用 amber.has 检测授权，捕获 Promise 拒绝，向用户显示原因。禁止在拒绝后改走其他权限。文件及网络响应限制 32 KiB，每插件并发 4 个请求、每秒 32 次，网络每分钟 12 次，总等待 30 秒。HTTPS 仅支持公开 IPv4 地址、标准端口、GET 和直接成功响应。域名逐个确认，不转发令牌或 cookie。

Optional `nameI18n` on the manifest and `titleI18n` on individual extensions map language tags (`zh-CN`, `en-US`) to labels. The original name/title is the fallback. Each command receives the launcher's current `locale` so your own UI can use the same language.

清单可用 `nameI18n`、各扩展可用 `titleI18n` 提供分语言名称，例如 `{"zh-CN":"会话记录","en-US":"Sessions"}`。缺少对应语言时显示原名称。命令回调的 `locale` 为执行时的启动器语言，可用于切换插件界面。

## SDK 1.1 · 主机设置和统计 / Settings and statistics

Keep the SDK major range at 1. Check `amber.minorVersion >= 1` before using new methods. For a 1.1-only tool declare `sdk.minor: 1` and check for support in your entry. Old hosts may ignore the minor field. Use the offline packager beside settings.mjs. The full example in examples/playtime includes the manifest, installable entry and translations.

SDK 主版本仍为 1。使用新接口前检查 `amber.minorVersion`。SDK 1.1 专用工具在清单中声明 `sdk.minor: 1`；旧宿主可能忽略此字段。保留打包器旁的 settings.mjs。examples/playtime 是可独立打包安装的双语游玩统计工具。

Declare `settings` as an array of fields with key, type, default, bilingual label and optional bilingual description. Types are boolean, select (options with value and label), number (min, max), text (maxLength), and instance (requires instances.read; empty string default). Read with `await amber.settings.get()` and subscribe to `settings.changed`. Users save/reset them in Developer mode. 授权实例选择器使用当前默认受管库，撤回实例权限后值为空。设置由宿主校验、保存和重置。

Grant `playtime.read` for `amber.playtime({from,to,group})`. Dates are local ISO dates, inclusive, group is date/instance/account. Unknown duration is null. Partial coverage only counts observed intervals. Account labels are anonymous groups. Missing history is never inferred. `mods.events` enables `mod.installed` for newly committed managed-mod installs. No synthetic historical install events. 日、实例与匿名账号分组共用本地时区；跨午夜分段，未知时长为 null。监听权限变更并清除已撤权的展示。

Use chart nodes with kind line/bar and points [{label,value}]; null breaks the line. dataTable nodes take columns, rows and pageSize. 筛选与分页由宿主控件处理。详见 sdk.d.ts 和 examples/playtime。交付完整源码及离线 pack/check 通过的安装包。

## Compatibility and budgets · 兼容与预算

SDK 1 (launcher 1.7.11) introduces the four extension points, isolated ECMAScript, presentation trees, the grants above and manual package replacement. Declare a closed SDK range. Check amber.version and amber.has before optional features. Breaking API changes require a new SDK major.

SDK 1 于 1.7.11 引入上述扩展点、事件和授权。通过 sdk.min/max、amber.version 和 amber.has 检查兼容性。单插件 QuickJS 堆 16 MiB，入口 500 ms、每个回调 250 ms，渲染树最多 800 节点、深度 24；单条消息 64 KiB。超出执行预算终止当前插件。安装包最大 4 MiB、最多 64 个文件。无远程入口或自动热更新。

## Independent offline content

Declare a content extension and the content.catalogue permission. After the user grants it, call amber.content.publishCatalogue(extensionId, projects) on activation and when permissions change. The existing content.provide method publishes links to storefront projects. The catalogue method publishes its own projects and versions.

See examples/independent-library. From the kit directory, run node package.mjs pack examples/independent-library /path/to/independent-library.amberplugin. Each version declares supported game versions and loaders, file name, size, SHA-256 and a .txt asset containing standard base64 for its JAR or ZIP. Files are limited to 512 KiB each and the normal plugin package limits apply. Include assets you have permission to distribute. The provider requires no network domains.

Enable the plugin, grant its catalogue permission, and open Plugin catalogues on a managed instance's Content page. Find the project, choose a compatible version, and review the installation plan. The host checks the declared compatibility, file size and SHA-256 and rechecks the publisher's current permission. Installation runs through the existing tasks and content transaction. The interface supports mods, resource packs and shaders. A resource pack can then be selected in Minecraft.

The offline atlas reads its bulk asset in bounded chunks. Grant assets.read and tasks.create, then open the atlas and choose Index atlas sections. Use Cancel under Plugin tasks in Task Center. The sample calls background.wait(id, ms) between batches to respect the host request budget and keeps the previous completed index if cancelled. A package that fails validation leaves the installed version available.
