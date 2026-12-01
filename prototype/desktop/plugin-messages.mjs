// SPDX-License-Identifier: MPL-2.0
import {getLocale,t} from './localization.mjs';

export function pluginLabel(item,field){
 return item[field+'I18n']?.[getLocale()]||item[field];
}

// Translate host diagnostics at the management UI boundary. SDK errors keep their codes.
const problems={
  "DENIED": "用户已取消操作。",
  "Safe startup": "安全启动期间无法启用插件。",
  "Developer mode disabled": "开发者模式已关闭。",
  "Plugin missing": "找不到此插件。",
  "Already installed; choose Replace": "此插件已安装，请选择「替换」。",
  "Already enabled": "插件已启用。",
  "Invalid grants": "所选权限与插件声明不符。",
  "Disable before adding permissions": "请先停用插件，再添加授权。",
  "No previous revision": "没有可回滚的历史版本。",
  "Inactive extension": "扩展操作不可用，请检查插件是否正在运行。",
  "INSTANCE_SCOPE": "目标实例不在当前授权范围内。",
  "Expected same plugin ID": "替换包的插件 ID 必须与当前插件一致。",
  "Select a development folder": "请选择开发副本的源码文件夹。",
  "Plugin ID changed": "插件 ID 已改变。",
  "Incompatible SDK range": "此插件与当前 SDK 版本不兼容。",
  "Invalid identity or version": "插件标识或版本号无效。",
  "Invalid .amberplugin envelope": "插件包结构无效。",
  "Invalid extension declaration": "扩展点声明无效。",
  "Invalid HTTPS domain": "声明的 HTTPS 域名无效。",
  "Unknown permission": "清单声明了未知权限。",
  "Invalid file count or duplicate name": "文件数量超限或文件名重复。",
  "Package too large": "插件包超过大小限制。",
  "Missing JS entry": "找不到声明的 JavaScript 入口。",
  "Invalid PNG": "PNG 资源无效。",
  "Invalid JPEG": "JPEG 资源无效。",
  "Invalid WebP": "WebP 资源无效。",
  "Source too large": "插件源文件超过大小限制。",
  "Expected a bounded ordinary file": "请选择大小在限制内的普通文件。",
  "File changed": "文件已变化，请重新载入。",
  "Select a real source folder": "请选择非链接的源码文件夹。",
  "Linked directory": "源码包含链接目录。",
  "Too many entries or linked source": "源码项目过多或包含链接。",
  "Runtime capacity exceeded": "同时运行的插件数已达上限。",
  "Chromium sandbox required": "运行插件需要 Chromium 沙箱。",
  "Plugin limit exceeded": "已安装插件数已达上限。",
  "Plugin initialization timed out": "插件初始化超时。",
  "Plugin stopped": "插件已停止。",
  "Changed package": "已安装的插件包发生变化。",
  "Invalid revision": "插件版本记录无效。",
  "Invalid installed identity": "已安装插件的标识无效。",
  "Invalid plugin registry": "插件安装记录无效。",
  "Installed identity or grants changed": "已安装插件的标识或权限已变化。",
  "Renderer unresponsive": "插件窗口无响应。",
  "Renderer memory limit exceeded": "插件窗口超过内存限制。"
};
export function pluginManagementError(reason){
 const key=Object.hasOwn(problems,reason)?problems[reason]:null;
 if(key)return t(key);
 if(reason.startsWith('Invalid asset: '))return t('插件资源无效：{0}',{0:reason.slice('Invalid asset: '.length)});
 if(reason.startsWith('Unexpected source file: '))return t('不支持的源码文件：{0}',{0:reason.slice('Unexpected source file: '.length)});
 return t('插件操作失败：{0}',{0:reason});
}
