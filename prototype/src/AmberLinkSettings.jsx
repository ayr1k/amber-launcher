// SPDX-License-Identifier: MPL-2.0
import './amberlink-settings.css';
import {useEffect,useState} from 'react';
import {CheckSetting} from './SettingRow';
import {ControlButton} from './ControlButton.mjs';
import {getLocale} from '../desktop/localization.mjs';
const copy=(zh,en)=>getLocale()==='zh-CN'?zh:en;
const captions={
 'instances.read':['查看实例','View instances'],
 'playtime.read':['查看游玩统计','View playtime statistics'],
 'room.read':['查看联机房间','View multiplayer room'],
 'game.target':['查看游戏指令目标','Read game command target'],
 'game.command':['向当前游戏发送指令','Send commands to the active game'],
 'map.read':['查看实时地图与玩家位置','View live map and player position'],
 'room.target':['读取当前指令目标','Read room command target'],
 'room.command':['以房主身份执行服务端指令','Run server commands as room host'],
 'room.manage':['创建、加入或离开房间','Create, join or leave rooms'],
 'accounts.read':['查看可用账号','View available accounts'],
 'accounts.select':['选择下次启动的账号','Select account for next launch'],
 'instances.launch':['启动所选实例','Launch selected instance']
};
export function useAmberLink(){
 const [state,setState]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{
  let live=true,seq=0;
  const refresh=async()=>{const n=++seq;try{const s=await window.amberDesktop.amberLink('state');if(live&&n===seq)setState(s);}catch(e){if(live)setError(e.message);}};
  refresh();window.addEventListener('focus',refresh);const timer=setInterval(refresh,5000);
  return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',refresh);};
 },[]);
 async function act(...args){setBusy(true);setError('');try{setState(await window.amberDesktop.amberLink(...args));}catch(e){setError(e.message);}finally{setBusy(false);}}
 return {state,busy,error,act};
}
export function AmberLinkSettings({controller:{state,busy,error,act}}){
 const groups=[
  [copy('游戏与实例','Game and instances'),['instances.read','instances.launch','game.target','map.read','game.command']],
  [copy('房间与联机','Rooms and multiplayer'),['room.read','room.target','room.manage','room.command']],
  [copy('账号与记录','Accounts and history'),['accounts.read','accounts.select','playtime.read']]
 ];
 return <section className="settings-group link-settings"><h2>AmberLink</h2>
 <p>{copy('选择此启动器允许手机访问的接口。撤回后立即停止提供对应数据。','Choose what this launcher shares with your phone. Revocation takes effect immediately.')}</p>
 {groups.map(([title,keys])=><fieldset key={title}><legend>{title}</legend><div>{keys.filter(k=>state.capabilities.includes(k)).map(key=><CheckSetting key={key} title={copy(...captions[key])} checked={state.grants.includes(key)} disabled={busy} onChange={e=>act('grant',key,e.target.checked)}/>)}</div></fieldset>)}
 <div className="inline-actions"><ControlButton className="button" disabled={busy} onClick={()=>act('pairing')}>{copy('打开手机配对窗口','Open phone pairing')}</ControlButton><ControlButton className="button secondary" disabled={busy} onClick={()=>act('uninstall')}>{copy('卸载此版本的 AmberLink 依赖','Uninstall AmberLink for this edition')}</ControlButton></div>
 {error&&<p role="alert">{error}</p>}</section>;
}
