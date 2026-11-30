// SPDX-License-Identifier: MPL-2.0
import {useEffect,useState} from 'react';
import {th} from './ThemeCanvas';
import {CheckSetting} from './SettingRow';
import {ControlButton as Button} from './ControlButton.mjs';
export function usePlugins(){
 const [state,setState]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{
  let live=true;
  const load=()=>window.amberDesktop?.plugins?.('state').then(s=>{if(live)setState(s);}).catch(e=>{if(live)setError(e.message);});
  load();window.addEventListener('amber-plugins',load);return()=>{live=false;window.removeEventListener('amber-plugins',load);};
 },[]);
 async function act(action,id,value){
  setError('');setBusy(true);
  try{setState(await window.amberDesktop.plugins(action,id,value));}
  catch(e){setError(e.message);}
  finally{setBusy(false);window.dispatchEvent(new Event('amber-plugins'));}
 }
 return {state,error,busy,act};
}
export function PluginActions({point,instanceId}){
 const {state,error,busy,act}=usePlugins();
 const items=(state?.items||[]).filter(r=>r.running).flatMap(r=>r.current.manifest.extensions.filter(x=>x.point===point).map(x=>({r,x})));
 if(!items.length&&!error)return null;
 return <section className="native-section"><h3>{th('社区插件','Community plugins')}</h3>{items.map(({r,x})=><Button key={r.id+'/'+x.id} disabled={busy} onClick={()=>act('open',r.id,{extension:x.id,instanceId})}>{x.title}</Button>)}{error&&<p role="alert">{error}</p>}</section>;
}
export function InstancePluginMenu({controller,instanceId}){
 const {state,act,busy,error}=controller;
 const commands=(state?.items||[]).filter(r=>r.running&&r.grants.includes('instances.read')).flatMap(r=>r.current.manifest.extensions.filter(x=>x.point==='instance').map(x=>({r,x})));
 if(!commands.length)return null;
 return <details><summary>{th('插件操作','Plugin actions')}</summary>{commands.map(({r,x})=><Button disabled={busy} key={r.id+'/'+x.id} onClick={()=>act('open',r.id,{extension:x.id,instanceId})}>{x.title}</Button>)}{error&&<p role="alert">{error}</p>}</details>;
}
function PluginRow({row,act,busy}){
 const m=row.current.manifest,available=[...m.permissions,...m.domains.map(d=>'https:'+d)];
 const [grants,setGrants]=useState(row.grants);
 return <article className="native-section"><h3>{m.name} · {m.version}</h3><p>{row.id} · SDK {m.sdk.min}–{m.sdk.max} · {row.running?th('运行中','Running'):th('已停止','Stopped')}</p><p>{th('来源','Source')} · {row.current.source}</p>
 <fieldset disabled={busy}><legend>{th('授权范围 · 默认受管实例库','Permissions · default managed library')}</legend>{available.map(p=><label key={p}><input type="checkbox" disabled={row.running&&!row.grants.includes(p)} checked={grants.includes(p)} onChange={e=>setGrants(g=>e.target.checked?[...g,p]:g.filter(x=>x!==p))}/>{p}</label>)}</fieldset>
 <div className="inline-actions">{(row.running?[['restrict','应用撤权','Apply revocation'],['disable','停用','Disable']]:[['enable','启用','Enable']]).concat([['revoke','撤回授权','Revoke grants'],['replace','替换','Replace']],row.current.folder?[['reload','重载开发副本','Reload source']]:[],row.previous?[['rollback','回滚','Roll back']]:[],[['uninstall','卸载','Uninstall']]).map(([key,zh,en])=><Button key={key} disabled={busy} onClick={()=>act(key,row.id,['enable','restrict'].includes(key)?grants:undefined)}>{th(zh,en)}</Button>)}</div>
 {row.running&&m.extensions.filter(x=>['settings','command'].includes(x.point)).map(x=><Button key={x.id} disabled={busy} onClick={()=>act('open',row.id,{extension:x.id})}>{x.title}</Button>)}
 <details><summary>{th('运行日志与错误','Runtime log and errors')}</summary><pre>{row.logs.join('\n')}</pre></details></article>;
}
export function DeveloperMode(){
 const {state,busy,error,act}=usePlugins();
 const [guide,setGuide]=useState(''),[guideError,setGuideError]=useState('');
 async function openGuide(){
  try{setGuideError('');setGuide(await window.amberDesktop.plugins('docs'));}
  catch(e){setGuideError(e.message);}
 }
 return <section className="settings-group"><h2>{th('开发者模式','Developer mode')}</h2>
 <p>{th('从本机安装社区插件，按插件选择授权。使用 --no-plugins 启动可跳过所有插件。','Install community plugins from disk and choose their permissions. Start with --no-plugins to skip every plugin.')}</p>
 <CheckSetting title={th('允许社区插件','Allow community plugins')} disabled={!state||busy||state.safe} checked={!!state?.active} onChange={e=>act('mode',null,e.target.checked)}/>
 {state?.safe&&<p>{th('当前为安全启动','Safe startup is active')}</p>}
 <div className="inline-actions"><Button disabled={busy} onClick={openGuide}>{th('打开插件说明','Open plugin documentation')}</Button><Button disabled={busy} onClick={()=>act('prompt')}>{th('复制 AI 开发提示词','Copy AI development prompt')}</Button>
 {state?.active&&<><Button disabled={busy} onClick={()=>act('import')}>{th('导入本地插件','Import local package')}</Button><Button disabled={busy} onClick={()=>act('folder')}>{th('载入开发文件夹','Load source folder')}</Button></>}</div>
 {guide&&<article className="native-section"><h3>{th('插件作者说明','Plugin author guide')}</h3><div className="inline-actions"><Button onClick={()=>act('kit')}>{th('打开 SDK 文件夹','Open SDK folder')}</Button><Button onClick={()=>setGuide('')}>{th('关闭说明','Close guide')}</Button></div><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{guide}</pre></article>}
 {(error||guideError)&&<p role="alert" className="error">{error||guideError}</p>}{state?.items.map(r=><PluginRow key={r.id+r.current.digest+JSON.stringify(r.grants)} row={r} act={act} busy={busy}/>)}</section>;
}
