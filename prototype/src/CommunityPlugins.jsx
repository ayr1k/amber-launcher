// SPDX-License-Identifier: MPL-2.0
import {pluginLabel} from '../desktop/plugin-messages.mjs';
import {useEffect,useState} from 'react';
import {th} from './ThemeCanvas';
import {t as translateText} from '../desktop/localization.mjs';
import {PluginSettings1712} from './PluginSettings1712';
import {CheckSetting} from './SettingRow';
import {ControlButton} from './ControlButton.mjs';
import './community-plugins.css';

function Button(props){return <ControlButton className="button secondary" {...props}/>;}

const permissionLabels={
  "playtime.read": "读取游玩汇总",
  "mods.events": "订阅模组安装完成事件",
  "libraries.read": "读取实例库信息",
  "instances.read": "读取实例信息",
  "tasks.read": "查看任务进度",
  "game.events": "订阅游戏启停事件",
  "instances.launch": "请求启动实例",
  "storage": "使用插件私有存储",
  "notify": "发送桌面通知",
  "files.read": "读取选定的文本文件",
  "files.write": "导出文本文件"
};
function permissionName(id){
 const names={'assets.read':['读取离线资源','Read offline assets'],'plugins.message':['与其他插件通信','Message other plugins'],'tasks.create':['创建后台任务','Create background tasks'],'content.provide':['提供下载目录','Provide download catalogues'],'content.catalogue':['提供随插件打包的可安装内容','Provide installable content bundled with the plugin']};
 if(names[id])return th(...names[id]);
 return permissionLabels[id]?translateText(permissionLabels[id]):translateText("发送 HTTPS 请求");
}
export function usePlugins(){
 const [state,setState]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{
  let live=true;
  const load=()=>window.amberDesktop?.plugins?.('state').then(s=>{if(live)setState(s);}).catch(e=>{if(live)setError(e.message);});
  load();
  window.addEventListener('amber-plugins',load);
  window.addEventListener('focus',load);
  return()=>{live=false;window.removeEventListener('amber-plugins',load);window.removeEventListener('focus',load);};
 },[]);
 async function act(action,id,value){
  setError('');setBusy(true);
  try{setState(await window.amberDesktop.plugins(action,id,value));return true;}
  catch(e){setError(e.message);return false;}
  finally{setBusy(false);window.dispatchEvent(new Event('amber-plugins'));}
 }
 return {state,error,busy,act};
}
export function InstancePluginMenu({controller,instanceId}){
 const {state,act,busy,error}=controller;
 const commands=(state?.items||[]).filter(r=>r.running&&r.grants.includes('instances.read')).flatMap(r=>r.current.manifest.extensions.filter(x=>x.point==='instance').map(x=>({r,x})));
 if(!commands.length)return null;
 return <details className="plugin-instance-menu"><summary>{th('插件操作','Plugin actions')}</summary><div className="inline-actions">{commands.map(({r,x})=><Button disabled={busy} key={r.id+'/'+x.id} onClick={()=>act('open',r.id,{extension:x.id,instanceId})}>{pluginLabel(x,'title')}</Button>)}</div>{error&&<p role="alert">{error}</p>}</details>;
}
function PluginRow({row,act,busy}){
 const m=row.current.manifest,available=[...m.permissions,...m.domains.map(d=>'https:'+d)];
 const [grants,setGrants]=useState(row.grants);
 const settingsActions=m.extensions.filter(x=>x.point==='settings');
 return <article className="native-section"><h3>{pluginLabel(m,'name')} · {m.version}</h3><p>{row.id} · SDK {m.sdk.min}–{m.sdk.max} · {row.running?th('运行中','Running'):th('已停止','Stopped')}</p><p>{th('来源','Source')} · {row.current.source}</p>
 {m.settings?.length>0&&<PluginSettings1712 row={row} act={act} busy={busy}/>}
 {available.length>0&&<fieldset className="plugin-grants" disabled={busy}>
  <legend>{th('授权范围 · 默认受管实例库','Permissions · default managed library')}</legend>
  <div className="plugin-grants-grid">{available.map(p=><CheckSetting key={p}
   title={permissionName(p)} description={p}
   disabled={row.running&&!row.grants.includes(p)} checked={grants.includes(p)}
   onChange={e=>setGrants(g=>e.target.checked?[...g,p]:g.filter(x=>x!==p))}/>)}</div>
 </fieldset>}
 <div className="inline-actions">{(row.running?[['restrict','应用撤权','Apply revocation'],['disable','停用','Disable']]:[['enable','启用','Enable']]).concat([['revoke','撤回授权','Revoke grants'],['replace','替换','Replace']],row.current.folder?[['reload','重载开发副本','Reload source']]:[],row.previous?[['rollback','回滚','Roll back']]:[],[['uninstall','卸载','Uninstall']]).map(([key,zh,en])=><Button key={key} disabled={busy} onClick={()=>act(key,row.id,['enable','restrict'].includes(key)?grants:undefined)}>{th(zh,en)}</Button>)}</div>
 {row.running&&settingsActions.length>0&&<div className="inline-actions">{settingsActions.map(x=><Button key={x.id} disabled={busy} onClick={()=>act('open',row.id,{extension:x.id})}>{pluginLabel(x,'title')}</Button>)}</div>}
 <details><summary>{th('运行日志与错误','Runtime log and errors')}</summary><pre>{row.logs.join('\n')}</pre></details></article>;
}
export function DeveloperMode(){
 const {state,busy,error,act}=usePlugins();
 const [guide,setGuide]=useState(''),[guideError,setGuideError]=useState(''),[copied,setCopied]=useState(false);
 async function openGuide(){
  try{setGuideError('');setGuide(await window.amberDesktop.plugins('docs'));}
  catch(e){setGuideError(e.message);}
 }
 return <section className="settings-group plugin-management"><h2>{th('开发者模式','Developer mode')}</h2>
 <p>{th('从本机安装社区插件，按插件选择授权。使用 --no-plugins 启动可跳过所有插件。','Install community plugins from disk and choose their permissions. Start with --no-plugins to skip every plugin.')}</p>
 <CheckSetting title={th('允许社区插件','Allow community plugins')} disabled={!state||busy||state.safe} checked={!!state?.active} onChange={e=>act('mode',null,e.target.checked)}/>
 {state?.safe&&<p>{th('当前为安全启动','Safe startup is active')}</p>}
 <div className="inline-actions"><Button disabled={busy} onClick={openGuide}>{th('打开插件说明','Open plugin documentation')}</Button><Button disabled={busy} onClick={async()=>setCopied(await act('prompt'))}>{th('复制 AI 开发提示词','Copy AI development prompt')}</Button>
 {state?.active&&<>{busy&&<Button onClick={()=>window.amberDesktop.plugins('cancel-import')}>{th('取消导入','Cancel import')}</Button>}<Button disabled={busy} onClick={()=>act('import')}>{th('导入本地插件','Import local package')}</Button><Button disabled={busy} onClick={()=>act('folder')}>{th('载入开发文件夹','Load source folder')}</Button></>}</div>
 {copied&&<p role="status">{translateText("提示词已复制。")}</p>}
 {guide&&<article className="native-section"><h3>{th('插件作者说明','Plugin author guide')}</h3><div className="inline-actions"><Button onClick={()=>act('kit')}>{th('打开 SDK 文件夹','Open SDK folder')}</Button><Button onClick={()=>setGuide('')}>{th('关闭说明','Close guide')}</Button></div><pre>{guide}</pre></article>}
 {(error||guideError)&&<p role="alert" className="error">{error||guideError}</p>}{state?.items.map(r=><PluginRow key={r.id+r.current.digest+JSON.stringify(r.grants)} row={r} act={act} busy={busy}/>)}</section>;
}
