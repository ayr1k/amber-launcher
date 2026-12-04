import {useState,useEffect} from 'react';
import {pluginLabel} from '../desktop/plugin-messages.mjs';
import {ControlButton} from './ControlButton.mjs';
import {th} from './ThemeCanvas';
export function Mounts({controller,point}){
 return (controller.state?.items||[]).filter(r=>r.running).flatMap(r=>r.current.manifest.extensions.filter(e=>e.point===point).map(e=>
  <ControlButton className={point==='home'?'button secondary':undefined} key={r.id+'/'+e.id} disabled={controller.busy} onClick={()=>controller.act('open',r.id,{extension:e.id})}>{pluginLabel(e,'title')}</ControlButton>));
}
export function PluginExtensions({onProject}){
 const [state,setState]=useState({tasks:[],sources:[]}),[query,setQuery]=useState(''),[error,setError]=useState('');
 useEffect(()=>{
  let live=true,pending=false;const refresh=async()=>{if(pending)return;pending=true;try{const value=await window.amberDesktop?.plugins?.('extensions');if(live&&value)setState(value);}catch(e){if(live)setError(e.message);}finally{pending=false;}};
  refresh();const timer=setInterval(refresh,1200);return()=>{live=false;clearInterval(timer);};
 },[]);
 if(error)return <p role="alert">{error}</p>;
 if(onProject)return state.sources.length>0&&<section className="native-section"><h2>{th('插件内容源','Plugin catalogues')}</h2>
 <label>{th('筛选项目','Filter projects')}<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
 {state.sources.map(s=><div key={s.owner+'/'+s.extension.id}><h3>{pluginLabel(s.extension,'title')}</h3><div className="inline-actions">{s.entries.filter(e=>(e.title+' '+(e.description||'')).toLowerCase().includes(query.trim().toLowerCase())).map(e=><ControlButton key={e.id} className="button secondary" onClick={()=>onProject(e)}>{e.title}</ControlButton>)}</div></div>)}</section>;
 return state.tasks.length>0&&<section className="native-section"><h2>{th('插件任务','Plugin tasks')}</h2>{state.tasks.map(t=><div className="inline-actions" key={t.id}><strong>{t.title}</strong><progress max="100" value={t.percent} aria-label={t.title}/><span>{t.percent}%</span><ControlButton className="button secondary" onClick={async()=>{try{setState(await window.amberDesktop.plugins('task-cancel',t.owner,t.id));}catch(e){setError(e.message);}}}>{th('取消','Cancel')}</ControlButton></div>)}</section>;
}
