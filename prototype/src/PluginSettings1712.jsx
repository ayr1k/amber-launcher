import {useEffect,useState} from 'react';
import {CheckSetting,SettingRow} from './SettingRow';
import {Select} from './Select';
import {ControlButton} from './ControlButton.mjs';
import {getLocale} from '../desktop/localization.mjs';
import {readSettings,validSetting} from '../desktop/plugin-kit/settings.mjs';
export function PluginSettings1712({row,act,busy}){
 const m=row.current.manifest,lang=getLocale()==='zh-CN'?'zh-CN':'en-US',zh=lang==='zh-CN';
 const [draft,setDraft]=useState(()=>readSettings(m,row.settings||{},row.grants)),[instances,setInstances]=useState([]),[error,setError]=useState('');
 useEffect(()=>{let live=true;if(m.settings.some(f=>f.type==='instance')&&row.grants.includes('instances.read'))window.amberDesktop.listInstances().then(r=>{if(live)setInstances(r);}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[m.id,JSON.stringify(row.grants)]);
 const set=(k,v)=>setDraft(d=>({...d,[k]:v}));
 return <fieldset disabled={busy} className="plugin-grants"><legend>{zh?'插件配置':'Plugin settings'}</legend>
 {m.settings.map(f=>{
  const title=f.label[lang],description=f.description?.[lang],v=draft[f.key];
  if(f.type==='boolean')return <CheckSetting key={f.key} title={title} description={description} checked={v} onChange={e=>set(f.key,e.target.checked)}/>;
  const selector=['select','instance'].includes(f.type);
  return <SettingRow key={f.key} title={title} description={description}>{selector?<Select aria-label={title} value={v} disabled={f.type==='instance'&&!row.grants.includes('instances.read')} onChange={e=>set(f.key,e.target.value)}>{f.type==='instance'?<><option value="">{zh?'未选择':'None'}</option>{instances.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</>:f.options.map(o=><option key={o.value} value={o.value}>{o.label[lang]}</option>)}</Select>:<input aria-label={title} type={f.type==='number'?'number':'text'} min={f.min} max={f.max} maxLength={f.maxLength} value={v} onChange={e=>set(f.key,f.type==='number'&&e.target.value!==''?Number(e.target.value):e.target.value)}/>}</SettingRow>;
 })}
 <div className="inline-actions"><ControlButton className="button secondary" onClick={async()=>{if(m.settings.some(f=>!validSetting(f,draft[f.key]))){setError(zh?'请检查输入范围。':'Check the value ranges.');return;}if(await act('settings',row.id,draft))setError('');}}>{zh?'保存配置':'Save settings'}</ControlButton><ControlButton className="button secondary" onClick={async()=>{if(await act('settings',row.id,null)){setDraft(readSettings(m,{},row.grants));setError('');}}}>{zh?'恢复默认配置':'Reset settings'}</ControlButton></div>{error&&<p role="alert">{error}</p>}</fieldset>;
}
