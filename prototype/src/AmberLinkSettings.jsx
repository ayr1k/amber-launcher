// SPDX-License-Identifier: MPL-2.0
import './amberlink-settings.css';
import qrcode from 'qrcode-generator';
import {useEffect,useMemo,useState} from 'react';
import {CheckSetting} from './SettingRow';
import {ControlButton} from './ControlButton.mjs';
import {getLocale} from '../desktop/localization.mjs';
const copy=(zh,en)=>getLocale()==='zh-CN'?zh:en;
function linkError(error,action){
 const msg=String(error?.message||'');
 if(/Candidate installer|Candidate size changed/i.test(msg))return copy('安装包与此候选版不匹配。请重新选择本轮验收的 AmberLink EXE。','Candidate installer mismatch. Choose the AmberLink EXE supplied for this build.');
 if(msg.includes('Installer exited 2'))return copy('无法验证当前启动器的安装位置。请修复此版本后重试。','This launcher installation could not be verified. Repair this edition and try again.');
 if(msg.includes('Official AmberLink mirror unavailable'))return copy('AmberLink 官方镜像暂不可用。请稍后重试。','The official AmberLink mirror is temporarily unavailable. Try again later.');
 if(msg.includes('Official download pending'))return copy('正式下载尚未开放。请选择已下载的候选 EXE。','The official download is not open yet. Choose the downloaded candidate EXE.');
 if(action==='install'||action==='local-candidate')return copy('安装未完成。请检查安装包和磁盘空间后重试。','Installation did not finish. Check the installer and available disk space, then retry.');
 if(action==='state')return copy('暂时无法读取连接状态。请重新打开 AmberLink 设置。','Connection status is unavailable. Reopen AmberLink settings.');
 return copy('操作未完成。请检查电脑端适配和连接状态后重试。','The action did not finish. Check the desktop companion and connection, then retry.');
}
const downloadPage='https://amber.ayuki-ayr1k.com/#/amberlink';
function qrImage(value){const code=qrcode(0,'M');code.addData(value);code.make();return code.createDataURL(5,20);}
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
  const refresh=async()=>{const n=++seq;try{const s=await window.amberDesktop.amberLink('state');if(live&&n===seq)setState(s);}catch(e){if(live&&n===seq)setError(linkError(e,'state'));}};
  refresh();window.addEventListener('focus',refresh);const timer=setInterval(refresh,busy?500:3000);
  return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',refresh);};
 },[busy]);
 async function act(...args){setBusy(true);setError('');try{setState(await window.amberDesktop.amberLink(...args));}catch(e){setError(linkError(e,args[0]));}finally{setBusy(false);}}
 return {state,busy,error,act};
}
export function AmberLinkSettings({controller:{state,busy,error,act}}){
 const phone=state?.phone||{},[copied,setCopied]=useState(false);
 const qr=useMemo(()=>{if(!phone.offer)return null;const code=qrcode(0,'M');code.addData(phone.offer);code.make();return code.createDataURL(5,20);},[phone.offer]);
 useEffect(()=>{setCopied(false);},[phone.offer]);
 const groups=[
  [copy('游戏与实例','Game and instances'),['instances.read','instances.launch','game.target','map.read','game.command']],
  [copy('房间与联机','Rooms and multiplayer'),['room.read','room.target','room.manage','room.command']],
  [copy('账号与记录','Accounts and history'),['accounts.read','accounts.select','playtime.read']]
 ];
 const downloading=state?.phase==='downloading',installing=state?.phase==='installing'||busy;
 const downloadQR=useMemo(()=>qrImage(downloadPage),[]);
 const mobile=<div className="link-invite link-download"><img src={downloadQR} alt={copy('Android 下载二维码','Android download QR code')}/><div><h3>{copy('下载 Android 应用','Download the Android app')}</h3><p>{copy('用手机相机扫码打开官方下载页。','Scan with your phone camera to open the official download page.')}</p><button type="button" className="text-button" onClick={()=>navigator.clipboard.writeText(downloadPage).then(()=>setCopied(true)).catch(()=>setCopied(false))}>{copied?copy('已复制','Copied'):copy('复制下载地址','Copy download address')}</button></div></div>;
 if(!state?.installed)return <section className="settings-group link-settings"><h2>AmberLink</h2>
 <section className="link-pair"><h3>{copy('电脑端适配','Desktop companion')}</h3>
 <p role="status">{!state?copy('正在检测…','Checking…'):downloading?copy('正在下载并校验','Downloading and verifying')+' · '+state.percent+'%':installing?copy('正在安装…','Installing…'):copy('尚未安装。选择此版本的启动器后即可配对手机。','Not installed. Set up this launcher edition to pair your phone.')}</p>
 {state?.candidate&&<p>{copy('正式下载尚未开放。请从本轮验收包中选择 AmberLink 安装程序。','The official download is not open yet. Select the AmberLink installer supplied for this candidate.')}</p>}
 {state&&<div className="inline-actions"><ControlButton className="button" disabled={!state.windows||busy||downloading||installing} onClick={()=>act(state.candidate?'local-candidate':'install')}>{state.candidate?copy('选择已下载的候选 EXE','Choose downloaded candidate EXE'):copy('安装电脑端适配','Install desktop companion')}</ControlButton></div>}
 {error&&<p role="alert">{error}</p>}</section>{mobile}</section>;
 return <section className="settings-group link-settings"><h2>AmberLink</h2>
 <section className="link-pair"><h3>{copy('手机配对','Phone pairing')}</h3><p role="status">{phone.online?copy('手机已连接','Phone connected'):phone.paired?copy('已记住手机，等待重连','Paired · waiting for phone'):copy('尚未配对手机','No paired phone')}</p>
 {qr&&<div className="link-invite"><img src={qr} alt={copy('手机配对二维码','Phone pairing QR code')}/><div><p>{copy('在同一 Wi-Fi 下，打开 AmberLink 扫码。二维码三分钟内有效。','On the same Wi-Fi, open AmberLink and scan. This code expires in three minutes.')}</p><details><summary>{copy('使用配对链接','Use a pairing link')}</summary><input aria-label={copy('配对链接','Pairing link')} readOnly value={phone.offer} onFocus={e=>e.target.select()}/><ControlButton className="text-button" onClick={async()=>{try{await navigator.clipboard.writeText(phone.offer);setCopied(true);}catch{setCopied(false);}}}>{copied?copy('已复制','Copied'):copy('复制链接','Copy link')}</ControlButton></details></div></div>}
 <div className="link-pair-actions">
 {qr?<ControlButton className="button secondary" disabled={busy} onClick={()=>act('cancel-pairing')}>{copy('取消配对码','Cancel code')}</ControlButton>:<ControlButton className="button" disabled={busy} onClick={()=>act('pairing')}>{copy('配对手机','Pair phone')}</ControlButton>}
 {phone.paired&&<ControlButton className="button secondary" disabled={busy} onClick={()=>{if(window.confirm(copy('移除配对后，这部手机需要重新扫码。','Remove this phone? It will need to pair again.')))act('forget-phone');}}>{copy('移除手机配对','Remove paired phone')}</ControlButton>}
 </div></section><details className="link-mobile-details"><summary>{copy("下载手机端","Get mobile app")}</summary>{mobile}</details>
 <div className="link-permissions-head"><div><h3>{copy('接口权限','Interface permissions')}</h3><p>{copy('选择此启动器允许手机访问的接口。撤回后立即停止提供对应数据。','Choose what this launcher shares with your phone. Revocation takes effect immediately.')}</p></div>
 <ControlButton className="button secondary" disabled={busy||state.capabilities.every(key=>state.grants.includes(key))} onClick={()=>act('grant-all')}>{copy('开启全部权限','Enable all permissions')}</ControlButton></div>
 {groups.map(([title,keys])=><fieldset key={title}><legend>{title}</legend><div>{keys.filter(k=>state.capabilities.includes(k)).map(key=><CheckSetting key={key} title={copy(...captions[key])} checked={state.grants.includes(key)} disabled={busy} onChange={e=>act('grant',key,e.target.checked)}/>)}</div></fieldset>)}
 <div className="inline-actions"><ControlButton className="button secondary" disabled={busy} onClick={()=>act('uninstall')}>{copy('卸载此版本的 AmberLink 依赖','Uninstall AmberLink for this edition')}</ControlButton></div>
 {error&&<p role="alert">{error}</p>}</section>;
}
