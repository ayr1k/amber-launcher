// SPDX-License-Identifier: MPL-2.0
import {pluginLabel} from '../desktop/plugin-messages.mjs';
import {useEffect,useState} from 'react';
import {ControlButton} from './ControlButton.mjs';
import {Select} from './Select';
import {t as translateText} from '../desktop/localization.mjs';

export function PluginLibrary({controller,onManage}){
 const {state,busy,error,act}=controller;
 const items=state?.items||[];
 const needsInstance=items.some(row=>row.running&&row.grants.includes('instances.read')&&row.current.manifest.extensions.some(x=>x.point==='instance'));
 const [instances,setInstances]=useState([]),[instanceId,setInstanceId]=useState(''),[loadError,setLoadError]=useState('');
 useEffect(()=>{
  if(!needsInstance)return;
  let live=true;
  // Plugin SDK v1 addresses the default managed library, including in Online mode.
  window.amberDesktop.listInstances().then(rows=>{if(live){setInstances(rows);setLoadError('');}}).catch(e=>{if(live)setLoadError(e.message);});
  return ()=>{live=false;};
 },[needsInstance]);
 const target=instances.find(i=>i.id===instanceId);
 return <section className="plugin-library">
  <div className="page-heading"><h1>{translateText("插件")}</h1>
   <ControlButton className="button secondary" onClick={onManage}>{translateText("管理插件")}</ControlButton>
  </div>
  {!items.length&&<p>{translateText("还没有安装插件。选择「管理插件」从本机导入。")}</p>}
  {needsInstance&&<label className="plugin-instance-picker">{translateText("实例操作目标（默认受管库）")}
   <Select value={target?.id||''} onChange={e=>setInstanceId(e.target.value)} disabled={!instances.length}>
    <option value="">{instances.length?translateText("选择目标实例"):translateText("默认库中没有实例")}</option>
    {instances.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}
   </Select></label>}
  {(error||loadError)&&<p role="alert" className="error">{error||loadError}</p>}
  {items.map(row=>{
   const manifest=row.current.manifest;
   return <article key={row.id} className="native-section">
    <h2>{pluginLabel(manifest,'name')}</h2>
    <p>{manifest.version} · {row.running?translateText("运行中"):translateText("已停止")}</p>
    {row.running&&manifest.extensions.length>0&&<div className="inline-actions">{manifest.extensions.filter(ext=>ext.point!=='content').map(ext=>{
     const scoped=ext.point==='instance';
     const allowed=!scoped||row.grants.includes('instances.read');
     return <ControlButton key={ext.id} className="button secondary" disabled={busy||!allowed||(scoped&&!target)}
      title={!allowed?translateText("需要读取实例权限"):scoped&&!target?translateText("请先选择目标实例"):undefined}
      onClick={()=>act('open',row.id,{extension:ext.id,...(scoped&&{instanceId:target.id})})}>{pluginLabel(ext,'title')}</ControlButton>;
    })}</div>}
   </article>;
  })}
 </section>;
}
