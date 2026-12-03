// SPDX-License-Identifier: MPL-2.0
import {app,BrowserWindow,session,ipcMain,dialog,clipboard,shell,Notification} from 'electron';
import {join,extname,dirname,resolve,sep} from 'node:path';
import {readFile,writeFile,unlink,realpath} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PluginStore,atomic,optional} from './plugin-store.mjs';
import {bounded,fromFile,fromFolder,check,sdk} from './plugin-kit/package.mjs';
import {getLocale,t} from './localization.mjs';
import {pluginLabel,pluginManagementError} from './plugin-messages.mjs';
import {readSettings,validSetting} from './plugin-kit/settings.mjs';
import {readAsset} from './plugin-kit/bulk.mjs';
import {httpsText} from './plugin-network.mjs';

const origin='amber-plugin://shell';
const text=(v,max)=>{check(typeof v==='string'&&Buffer.byteLength(v)<=max,'MESSAGE_LIMIT');return v;};
const grantsOf=m=>[...m.permissions,...m.domains.map(d=>'https:'+d)];
const html='<!doctype html><html><meta charset=utf-8><meta name=viewport content="width=device-width"><style>body{font:15px system-ui,sans-serif;color:#182b23;background:#fafbf8;margin:24px}table{border-collapse:collapse;width:100%}td,th{padding:8px;text-align:left;border-bottom:1px solid #ccd6cf}button,input{font:inherit;padding:6px;margin:4px}button{cursor:pointer}pre{white-space:pre-wrap}</style><body><script type=module src="/plugin.js"></script></body></html>';
const csp="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
import {capability,extensionsCall,extensionState,cancelExtensionTask} from './plugin-extensions180.mjs';
import {lookupBundledCatalogue} from './plugin-catalogue180.mjs';
export class PluginHost{
 constructor({base,assets,owner,services}){
  Object.assign(this,{base,assets,owner,services});
  this.kit=join(base,'plugin-kit');this.root=join(app.getPath('userData'),'community-plugins');
  this.switchPath=join(app.getPath('userData'),'developer-mode.json');
  this.store=new PluginStore(this.root);this.runs=new Map();this.senders=new Map();this.logs=new Map();
  this.safe=process.argv.includes('--safe-mode')||process.argv.includes('--no-plugins');
  this.active=false;this.busy=false;
  const sender=e=>{
   const run=this.senders.get(e.sender.id);
   check(run&&e.sender===run.win.webContents&&e.senderFrame===e.sender.mainFrame&&e.senderFrame.url===origin+'/','UNKNOWN_PLUGIN');
   return run;
  };
  ipcMain.handle('plugin:init',e=>{const r=sender(e);return {files:r.pkg.files,entry:r.pkg.manifest.entry,version:r.pkg.manifest.sdk.min>=2?2:1,grants:r.grants};});
  ipcMain.handle('plugin:call',(e,method,value)=>this.call(sender(e),method,value));
  ipcMain.on('plugin:ready',e=>{try{sender(e).ready();}catch{}});
  ipcMain.on('plugin:fault',(e,reason)=>{try{const r=sender(e);this.fail(r,text(reason,1200));}catch{}});
  app.on('before-quit',()=>{this.active=false;for(const id of this.runs.keys())this.stop(id);});
 }
 async initialize(){
  if(!this.safe && (await optional(this.switchPath,false))===true){
   await this.store.open();this.active=true;
   for(const [id,row] of Object.entries(this.store.registry))if(row.enabled)await this.start(id).catch(e=>this.log(id,e.message));
  }
 }
 log(id,msg,format='diagnostic'){
  const entries=this.logs.get(id)||[];entries.push({at:new Date().toISOString(),msg:String(msg).slice(0,500),format});
  this.logs.set(id,entries.slice(-50));
 }
 state(){
  return {active:this.active,safe:this.safe,sdk,items:this.active?Object.entries(this.store.registry).map(([id,row])=>({
   id,...row,running:this.runs.has(id),logs:(this.logs.get(id)||[]).map(({at,msg,format})=>at+' '+(format==='message'?t(msg):format==='diagnostic'?pluginManagementError(msg):msg))
  })):[]};
 }
 stop(id){
  const r=this.runs.get(id);if(!r)return;
  this.runs.delete(id);this.senders.delete(r.senderId);r.abort.abort(Error('REVOKED'));
  clearInterval(r.monitor);r.reject?.(Error('Plugin stopped'));
  if(!r.win.isDestroyed())r.win.destroy();
  r.ses.protocol.unhandle('amber-plugin');
 }
 fail(r,reason){if(this.runs.get(r.id)===r){this.log(r.id,reason);this.stop(r.id);}}
 async spawn(id,pkg,grants){
  check(!app.commandLine.hasSwitch('no-sandbox'),'Chromium sandbox required');
  check(this.active&&this.runs.size<8,'Runtime capacity exceeded');
  const ses=session.fromPartition('plugin-'+randomUUID(),{cache:false});
  ses.setPermissionCheckHandler(()=>false);ses.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
  ses.on('will-download',e=>e.preventDefault());
  ses.protocol.handle('amber-plugin',async req=>{
   if(req.url===origin+'/')return new Response(html,{headers:{'Content-Type':'text/html;charset=utf-8','Content-Security-Policy':csp}});
   const url=new URL(req.url);
   if(url.host!=='shell'||url.search||!/^\/(?:plugin\.js|assets\/[a-zA-Z0-9_.-]+\.js)$/.test(url.pathname))return new Response(null,{status:404});
   try{return new Response(await readFile(join(this.assets,url.pathname.slice(1))),{headers:{'Content-Type':'application/javascript'}});}
   catch{return new Response(null,{status:404});}
  });
  ses.webRequest.onBeforeRequest((details,cb)=>cb({cancel:!details.url.startsWith(origin+'/')&&!details.url.startsWith('data:image/')}));
  const win=new BrowserWindow({show:false,title:t('{0} · 社区插件',{0:pluginLabel(pkg.manifest,'name')}),width:760,height:560,autoHideMenuBar:true,
   webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false,nodeIntegrationInWorker:false,webSecurity:true,
    webviewTag:false,devTools:false,backgroundThrottling:false,preload:join(this.base,'plugin-preload.cjs')}});
  win.removeMenu();const wc=win.webContents;
  wc.setWindowOpenHandler(()=>({action:'deny'}));for(const name of ['will-navigate','will-frame-navigate','will-attach-webview'])wc.on(name,e=>e.preventDefault());
  win.on('page-title-updated',e=>e.preventDefault());
  win.on('close',e=>{if(this.runs.get(id)?.win===win){e.preventDefault();win.hide();}});
  const r={id,pkg,grants:[...grants],win,ses,senderId:wc.id,abort:new AbortController(),calls:0,rate:[],network:[],interactive:false,jobs:new Map(),sources:new Map()};
  this.runs.set(id,r);this.senders.set(wc.id,r);
  wc.on('render-process-gone',(_e,d)=>this.fail(r,'Renderer stopped: '+d.reason));
  win.on('unresponsive',()=>this.fail(r,'Renderer unresponsive'));
  r.monitor=setInterval(()=>{
   const metric=app.getAppMetrics().find(p=>p.pid===wc.getOSProcessId());
   if(metric?.memory.workingSetSize>192*1024)this.fail(r,'Renderer memory limit exceeded');
  },2000);
  let timer;
  const ready=new Promise((ok,fail)=>{r.ready=ok;r.reject=fail;timer=setTimeout(()=>fail(Error('Plugin initialization timed out')),8000);});
  try{await Promise.all([ready,win.loadURL(origin+'/')]);this.log(id,'插件已启用','message');}
  catch(e){this.fail(r,e.message);throw e;}finally{clearTimeout(timer);r.reject=null;}
 }
 async start(id){
  const row=this.store.registry[id];const pkg=await this.store.load(row.current);
  check(pkg.manifest.id===id&&row.grants.every(p=>grantsOf(pkg.manifest).includes(p)),'Installed identity or grants changed');
  await this.spawn(id,pkg,row.grants);
 }
 event(name,value){
  for(const r of this.runs.values())if(r.grants.includes(name==='mod.installed'?'mods.events':'game.events')){try{r.win.webContents.send('plugin:event',{type:name,value});}catch(e){this.fail(r,e.message);}}
 }
 async confirm(message,detail){
  const result=await dialog.showMessageBox(this.owner(),{type:'question',title:t('社区插件'),message,detail,
   buttons:[t('取消'),t('允许')],defaultId:0,cancelId:0});check(result.response===1,'DENIED');
 }
 async manage(action,id,value){
  if(action==='state')return this.state();
  if(action==='extensions')return extensionState(this.runs);
  if(action==='task-cancel'){
   cancelExtensionTask(this.runs.get(id),value);return extensionState(this.runs);
  }
  if(action==='docs')return readFile(join(this.kit,'AUTHOR.md'),'utf8');
  if(action==='kit'){const error=await shell.openPath(this.kit);check(!error,error);return this.state();}
  if(action==='prompt'){
   const [guide,types]=await Promise.all(['AUTHOR.md','sdk.d.ts'].map(f=>readFile(join(this.kit,f),'utf8')));
   clipboard.writeText('使用以下 SDK 开发独立社区插件，交付源码及可安装包。 Build an independent plugin and deliver source and an installable package.\n'+guide+'\n'+types);
   return this.state();
  }
  if(action==='cancel-import'){this.importAbort?.abort(Error('CANCELLED'));return this.state();}
  check(!this.busy,t('请等待当前插件操作完成。'));this.busy=true;
  try{
   if(action==='mode'){
    check(!this.safe&&typeof value==='boolean','Safe startup');
    if(value)await this.store.open();
    else for(const key of this.runs.keys())this.stop(key);
    this.active=value;await atomic(this.switchPath,value);
    if(value)for(const [key,row] of Object.entries(this.store.registry))if(row.enabled&&!this.runs.has(key))await this.start(key).catch(e=>this.log(key,e.message));
    return this.state();
   }
   check(this.active,'Developer mode disabled');
   const row=Object.hasOwn(this.store.registry,id)?this.store.registry[id]:null;
   if(['import','folder','replace','reload'].includes(action)){
    const reload=action==='reload',folder=action==='folder'||reload&&row?.current.folder;
    let path;
    if(reload){check(folder,'Select a development folder');path=row.current.source;}
    else{
     const result=await dialog.showOpenDialog(this.owner(),{properties:[folder?'openDirectory':'openFile'],...(!folder&&{filters:[{name:t('社区插件'),extensions:['amberplugin']}]})});
     if(result.canceled)return this.state();path=result.filePaths[0];
    }
    this.importAbort=new AbortController();
    const expected=reload||action==='replace'?id:null;
    const key=await this.store.installPath(path,folder,expected,this.importAbort.signal);
    this.stop(key);await this.store.collect();this.log(key,'插件已校验并安装，启用时可选择权限。','message');
   }else{
    check(row,'Plugin missing');
    if(action==='settings'){
     const m=row.current.manifest,fields=m.settings||[],settings=value??{};
     check(typeof settings==='object'&&!Array.isArray(settings)&&Object.keys(settings).every(k=>fields.some(f=>f.key===k)),'Invalid settings');
     for(const f of fields)if(Object.hasOwn(settings,f.key)){
      check(validSetting(f,settings[f.key]),'Invalid setting value');
      if(f.type==='instance'&&settings[f.key])check(row.grants.includes('instances.read')&&(await this.services.instances()).some(i=>i.id===settings[f.key]),'INSTANCE_SCOPE');
     }
     await this.store.update(rows=>{rows[id].settings=settings;});
     const r=this.runs.get(id);if(r)r.win.webContents.send('plugin:event',{type:'settings.changed',value:readSettings(m,settings,r.grants)});
    }else if(action==='enable'){
     check(!this.runs.has(id),'Already enabled');const available=grantsOf(row.current.manifest);check(Array.isArray(value)&&value.every(p=>available.includes(p)),'Invalid grants');const grants=[...new Set(value)];
     await this.confirm(t('启用插件「{0}」',{0:pluginLabel(row.current.manifest,'name')}),[id,t('来源：{0}',{0:row.current.source}),t('默认受管实例库'),...grants].join('\n'));
     await this.store.update(rows=>{rows[id].grants=grants;rows[id].enabled=true;});
     try{await this.start(id);}catch(e){await this.store.update(rows=>{const row=rows[id];row.enabled=false;row.grants=[];if(row.previous)[row.current,row.previous]=[row.previous,row.current];});throw e;}
     }else if(action==='restrict'){
     check(Array.isArray(value)&&value.every(p=>row.grants.includes(p)),'Disable before adding permissions');
     const r=this.runs.get(id);
     if(r){if(!value.includes('tasks.create')){for(const job of r.jobs.keys())r.win.webContents.send('plugin:event',{type:'tasks.cancelled',value:{id:job}});r.jobs.clear();}for(const [key,source] of r.sources)if(!value.includes(source.projects?'content.catalogue':'content.provide'))r.sources.delete(key);r.grants=[...value];const old=r.abort;r.abort=new AbortController();old.abort(Error('REVOKED'));
      r.win.webContents.send('plugin:event',{type:'permissions',value:r.grants});}
     await this.store.update(rows=>{rows[id].grants=[...value];});
    }else if(action==='disable'||action==='revoke'){
     this.stop(id);await this.store.update(rows=>{rows[id].enabled=false;if(action==='revoke')rows[id].grants=[];});
    }else if(action==='rollback'){
     await this.store.rollback(id);this.stop(id);
    }else if(action==='uninstall'){
     await this.confirm(t('卸载插件「{0}」',{0:pluginLabel(row.current.manifest,'name')}),t('删除此插件的安装包、历史版本和私有数据。'));
     this.stop(id);await this.store.update(rows=>{delete rows[id];});await this.store.collect();
     await unlink(join(this.root,id+'.data.json')).catch(e=>{if(e.code!=='ENOENT')throw e;});this.logs.delete(id);
    }else if(action==='open'){
     const r=this.runs.get(id),ext=row.current.manifest.extensions.find(x=>x.id===value?.extension);
     check(r&&ext,'Inactive extension');
     const instanceId=ext.point==='instance'?value.instanceId:null;
     if(instanceId!==null)check(r.grants.includes('instances.read')&&(await this.services.instances()).some(x=>x.id===instanceId),'INSTANCE_SCOPE');
     r.win.setTitle(t('{0} · 社区插件',{0:pluginLabel(r.pkg.manifest,'name')}));
     r.win.show();r.win.focus();r.win.webContents.send('plugin:event',{type:'command',value:{id:ext.id,instanceId,locale:getLocale()}});
    }else throw Error('Unknown management operation');
   }
   return this.state();
  }catch(e){throw Error(pluginManagementError(e.message));}finally{this.busy=false;this.importAbort=null;}
 }
 async checkPickedDirectory(path){
  const canonical=await realpath(dirname(path));
  const paths=[app.getPath('userData'),app.getAppPath(),this.services.gameRoot,...(await this.services.protectedLibraries())];
  const key=p=>process.platform==='win32'?resolve(p).toLowerCase():resolve(p);
  const parent=key(canonical);
  check(!paths.some(dir=>parent===key(dir)||parent.startsWith(key(dir)+sep)),'Protected directory');
 }
 catalogue(operation,id){check(this.active,'Plugin catalogues unavailable');return lookupBundledCatalogue(this.runs,operation,id);}
 async call(r,method,value){
  const guard=()=>{r.abort.signal.throwIfAborted();check(this.active&&this.runs.get(r.id)===r,'REVOKED');};
  guard();const now=Date.now();
  r.rate=r.rate.filter(t=>now-t<1000);check(r.rate.length<32&&r.calls<4,'BUSY');r.rate.push(now);r.calls++;
  const signal=AbortSignal.any([r.abort.signal,AbortSignal.timeout(30000)]);
  const valid=()=>{guard();signal.throwIfAborted();};
  const perform=async()=>{
   text(JSON.stringify(value),65536);text(method,64);
   const permission=capability(method);
   if(!['https','log','settings.get'].includes(method))check(r.grants.includes(permission),'PERMISSION_DENIED');
   let result=null;const file=join(this.root,r.id+'.data.json');
   switch(method){
    case 'tasks.start':case 'tasks.update':case 'tasks.finish':case 'tasks.wait':case 'content.provide':case 'content.catalogue':case 'plugins.message':
     check(r.pkg.manifest.sdk.min===2,'Incompatible SDK');result=await extensionsCall(r,method,value,this.runs,signal);break;
    case 'assets.read':{
     const item=this.store.registry[r.id]?.current;check(item?.header,'Missing bulk asset');
     result=await readAsset(join(this.root,item.digest+'.amberplugin'),item.header,value.offset,value.length);break;
    }
    case 'log':this.log(r.id,text(value,1000),'author');break;
    case 'playtime.read':result=await this.services.playSummary(value||{});break;
    case 'libraries.read':result=await this.services.libraries();break;
    case 'instances.read':result=await this.services.instances();break;
    case 'tasks.read':result=await this.services.tasks();break;
    case 'settings.get':result=readSettings(r.pkg.manifest,this.store.registry[r.id].settings||{},r.grants);break;
    case 'storage.get':result=await optional(file,null);break;
    case 'storage.set':await atomic(file,value,valid);break;
    case 'https':{
     r.network=r.network.filter(t=>now-t<60000);check(r.network.length<12,'TRAFFIC_LIMIT');r.network.push(now);
     result=await httpsText(value,r.grants.filter(x=>x.startsWith('https:')).map(x=>x.slice(6)),signal);break;
    }
    case 'notify':new Notification({title:pluginLabel(r.pkg.manifest,'name'),body:text(value,400)}).show();break;
    case 'instances.launch':
    case 'files.read':
    case 'files.write':{
     check(!r.interactive,'DIALOG_PENDING');r.interactive=true;
     try{
      if(method==='instances.launch'){
       const item=(await this.services.instances()).find(x=>x.id===value);check(item,'INSTANCE_SCOPE');valid();
       await this.confirm(t('启动游戏「{0}」',{0:item.name}),t('{0} 请求启动默认受管库中的 {1}，将使用启动器的账号与内存设置。',{0:pluginLabel(r.pkg.manifest,'name'),1:item.id}));
       valid();await this.services.launch(item.id,valid,signal);
      }else if(method==='files.read'){
       const pick=await dialog.showOpenDialog(this.owner(),{title:t('{0} · 读取文本',{0:pluginLabel(r.pkg.manifest,'name')}),properties:['openFile'],filters:[{name:t('文本文件'),extensions:['txt','json','csv']}]});
       valid();check(!pick.canceled,'DENIED');check(['.txt','.json','.csv'].includes(extname(pick.filePaths[0]).toLowerCase()),'Choose a text file');await this.checkPickedDirectory(pick.filePaths[0]);valid();result=(await bounded(pick.filePaths[0],32768)).toString('utf8');
      }else{
       const content=text(value,32768);
       const pick=await dialog.showSaveDialog(this.owner(),{title:t('{0} · 导出新文件',{0:pluginLabel(r.pkg.manifest,'name')}),defaultPath:'export.txt',filters:[{name:t('文本文件'),extensions:['txt','csv']}]});
       valid();check(!pick.canceled,'DENIED');check(['.txt','.csv'].includes(extname(pick.filePath).toLowerCase()),'Choose .txt or .csv');
       await this.checkPickedDirectory(pick.filePath);
       valid();await writeFile(pick.filePath,content,{flag:'wx'});break;
      }
     }finally{r.interactive=false;}break;
    }
    default:throw Error('Unknown SDK operation');
   }
   valid();text(JSON.stringify(result),65536);return result;
  };
  let abort;
  try{return await Promise.race([perform(),new Promise((_,fail)=>{abort=()=>fail(signal.reason);signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();})]);}
  catch(e){throw Error(this.services.redact(String(e.message)).slice(0,400));}finally{signal.removeEventListener('abort',abort);r.calls--;}
 }
}
