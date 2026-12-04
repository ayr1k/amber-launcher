import {mcimProvider180} from './curseforge-mcim180.mjs';
import {cfVersion} from './curseforge141.mjs';
import {bundledContentId} from './plugin-catalogue180.mjs';
import {filesStamp174} from './migration-plan174.mjs';
import {recoverModUpdate} from './mod-updates.mjs';
import {instanceState170,contentState170} from './content-state170.mjs';
import {conflicts153} from './room-sync-recovery153.mjs';
import {requireRoomSyncReady152} from './room-sync152.mjs';
import {quiltVersions,quiltProfile} from './quilt142.mjs';
import {retainUpgrade140,applyUpgrade140} from './pack-upgrade140.mjs';
// SPDX-License-Identifier: MPL-2.0
import {g} from './guided-text.mjs';
import {validateNetwork,networkDefaults} from './network.mjs';
import {validateAppearance,appearanceDefaults} from './theme-schema.mjs';
import {validateGraphicsMode} from './graphics.mjs';
import {recoverInstance} from './recovery.mjs';
import {validateBackground} from './backgrounds.mjs';
import {validateLayout,defaultLayout} from './layout-schema.mjs';
import {configureLiteOverlay} from './legacy-combinations.mjs';
import {canCombine} from './compatibility.mjs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFile, mkdir, copyFile, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { atomicJson } from './core.mjs';
import { digest, safePath } from './download.mjs';
import { fabricVersions } from './fabric.mjs';
import { liteVersions } from './liteloader.mjs';
import { loaderVersions } from './loaders.mjs';
import { importOptifine, optifineGame } from './local-content.mjs';
import { installOptifine } from './optifine.mjs';

import {startupDefaults160,validateStartup160} from './preferences160.mjs';
export const defaults={prelaunchMemory164:false,startup160:startupDefaults160,network:networkDefaults,appearance:appearanceDefaults,graphicsMode:'system',closeBehavior:'server',windowCorners:'system',titlebarColor:'theme',language:"system",copyLoginCode:true,defaultAccountId:null,panelOpacity:100,background:'forest',theme:'system',uiStyle:'square',accent:'forest',density:'comfortable',motion:true,fontSize:14,threads:8,memory:4,layout:defaultLayout};
export function validateSettings(input){
 const s={...defaults,...input};
 if(typeof s.prelaunchMemory164!=='boolean')throw Error('Invalid prelaunch memory preference');
 if(!['server','tray','quit'].includes(s.closeBehavior))throw Error('Invalid close behavior / 关闭行为无效');
 s.startup160=validateStartup160(s.startup160);
 s.network=validateNetwork(s.network);
 validateGraphicsMode(s.graphicsMode);
 if(!['square','system'].includes(s.windowCorners)||!['theme','accent'].includes(s.titlebarColor))throw Error('窗口设置无效。');
 if(typeof s.language!=="string"||!(/^(system|zh-CN|en-US|x-[a-z0-9-]{2,32})$/.test(s.language))||typeof s.copyLoginCode!=="boolean")throw Error("语言或剪贴板设置无效。");
 if(!Number.isInteger(s.panelOpacity)||s.panelOpacity<60||s.panelOpacity>100)throw Error('面板不透明度应为 60–100%。');
 if(!['square','rounded'].includes(s.uiStyle)||!['system','light','dark'].includes(s.theme)||!['forest','amber','slate'].includes(s.accent)||!['comfortable','compact'].includes(s.density)||typeof s.motion!=='boolean'||![13,14,16,18].includes(s.fontSize)||!Number.isInteger(s.threads)||s.threads<1||s.threads>128||!Number.isInteger(s.memory)||s.memory<1||s.memory>32)throw Error('设置值不在支持范围内。');
 if(s.defaultAccountId!==null&&(typeof s.defaultAccountId!=='string'||s.defaultAccountId.length>100||!/^[a-zA-Z0-9_-]*$/.test(s.defaultAccountId)))throw Error('默认账号无效。');
 s.appearance=validateAppearance(s.appearance);s.layout=validateLayout(s.layout);s.background=validateBackground(s.background);
 return Object.fromEntries(Object.keys(defaults).map(k=>[k,s[k]]));
}
function pinnedContentIdentity(plan){
 return JSON.stringify(plan.files.map(({versionId,hash,size})=>[versionId,hash,size]).sort((a,b)=>a[0].localeCompare(b[0])));
}

export class Settings{
 constructor(root){this.path=join(root,'preferences.json');}
 async get(){try{const input=JSON.parse(await readFile(this.path,'utf8'));try{validateAppearance(input.appearance);}catch{await atomicJson(this.path+'.appearance-recovery.json',{appearance:input.appearance});input.appearance={...appearanceDefaults};await atomicJson(this.path,input);this.recovery='Invalid appearance restored to classic. / 外观配置损坏，已恢复经典外观，原配置已保留。';}return validateSettings(input);}catch(e){if(e.code==='ENOENT')return structuredClone(defaults);throw e;}}
 async save(input){const value=validateSettings(input);await atomicJson(this.path,value);return value;}
}
export function validateManifest(value){
 if(value?.format!=='amber-mod-list'||value.schema!==1||!Array.isArray(value.mods)||value.mods.length>500)throw Error('不支持的迁移清单（最多 500 个模组）。');
 return {format:'amber-mod-list',schema:1,strict:value.strict===true,source:String(value.source||'导入的清单').slice(0,100),mods:value.mods.map(m=>{if(m.projectId!=null&&!/^[a-zA-Z0-9]{1,100}$/.test(m.projectId))throw Error('清单包含无效项目 ID。');return {provider:'modrinth',projectId:m.provider&&m.provider!=='modrinth'?null:m.projectId||null,versionId:typeof m.versionId==='string'?m.versionId.slice(0,100):null,version:typeof m.version==='string'?m.version.slice(0,100):null,title:String(m.title||m.projectId||'未知模组').slice(0,200),enabled:m.enabled!==false,reason:m.provider&&m.provider!=='modrinth'?'不支持此清单的内容来源':String(m.reason||'').slice(0,300)};})};
}
export class Workflows{
 constructor(core,content){this.core=core;this.content=content;this.context=new AsyncLocalStorage();this.scopes=new Set();this.recentScopes=new Map();this.resumes=new Map();core.workflowGuard=(id)=>{const own=this.context.getStore();if([...this.scopes].some(s=>s!==own&&(s.key==='*'||!id||s.instanceId===id)))throw Error('This instance has an active task / 请等待此实例的任务结束');if(own?.cancelled)throw Error('Installation cancelled / 安装已取消');};}
 get setupSignal(){return this.context.getStore()?.controller.signal;}
 get active(){return this.scopes.size>0;}
 get cancelled(){return this.context.getStore()?.cancelled||false;}
 set cancelled(v){const scope=this.context.getStore();if(scope)scope.cancelled=v;}
 get lastSetup(){return this.context.getStore()?.instanceId||this._lastSetup||null;}
 set lastSetup(id){const scope=this.context.getStore();if(scope)scope.instanceId=id;this._lastSetup=id;}
 async exclusive(fn,key='*'){if([...this.scopes].some(s=>key==='*'||s.key==='*'||s.key===key||s.instanceId===key)||this.core.jobs.some(j=>j.state==='running'&&(key==='*'||j.instanceId===key)))throw Error('This operation is already active / 请等待此操作结束');const scope={key,instanceId:key.startsWith('new:')?null:key,cancelled:false,controller:new AbortController()};this.scopes.add(scope);this.recentScopes.set(key,scope);if(this.recentScopes.size>100)this.recentScopes.delete(this.recentScopes.keys().next().value);try{return await this.context.run(scope,fn);}finally{this.scopes.delete(scope);if(key==='*')this.core.operation=null;}}
 cancel(id){for(const scope of this.scopes)if(!id||scope.instanceId===id||scope.key===id){scope.cancelled=true;scope.controller.abort(Error('Installation cancelled / 安装已取消'));for(const j of this.core.jobs.filter(j=>j.state==='running'&&j.instanceId===scope.instanceId))this.core.cancel(j.id);}}
 checkCancelled(){if(this.cancelled)throw Error('Installation cancelled / 安装已取消');}
 state(key){const s=key?this.recentScopes.get(key):null;return key?{active:this.scopes.has(s),cancelled:s?.cancelled||false,instanceId:s?.instanceId||null}:{active:this.active,cancelled:this.cancelled,instanceId:this.lastSetup};}
 async resumeRoom153(id,manifest,afterSetup,signal){return this.exclusive(async()=>{
  this.lastSetup=id;signal.throwIfAborted();const target=await conflicts153(this.core,id,manifest);if(target.conflicts.length)throw Error('Local file conflict: '+target.conflicts.join(', '));
  const record=target.record;record.completed=(record.completed||[]).filter(step=>step!=='content');
  return this.runPlan(id,record,async item=>{signal.throwIfAborted();await afterSetup(item);signal.throwIfAborted();});
 },id);}
 async retry(id){return this.exclusive(async()=>{this.lastSetup=id;const dir=await this.core.instancePath(id);await this.core.requireStopped(dir);let record=null;try{record=JSON.parse(await readFile(join(dir,'setup-report.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  if(record?.roomSync&&record.state!=='done')throw Error('Return to the room, preview and confirm synchronization again / 请返回房间重新预览并确认同步');
  await requireRoomSyncReady152(this.core,id);
  if(record&&record.state!=='done'){if(record.schema!==2||!record.input)throw Error('此旧版任务没有完整安装计划，请在版本设置中继续。');const resume=this.resumes.get(id);return resume?resume():this.runPlan(id,record);}
  try{const r=JSON.parse(await readFile(join(await instanceState170(this.core,id),'content-task.json'),'utf8'));if(!['done','dismissed'].includes(r.state))return this.runContent(id,r);}catch(e){if(e.code!=='ENOENT')throw e;}
  try{const r=JSON.parse(await readFile(join(dir,'download-task.json'),'utf8'));if(r.schema===1&&r.state!=='done'&&['install','java'].includes(r.kind))return this.wait(await (r.kind==='java'?this.core.prepareJava(id):this.core.install(id,{threads:this.core.downloadThreads||8})));}catch(e){if(e.code!=='ENOENT')throw e;}
  return (await this.core.metadata(id)).item;
 },id);}
 async pending(){const result=[];for(const item of await this.core.listInstances()){for(const filename of ['setup-report.json','content-task.json','download-task.json']){try{const r=JSON.parse(await readFile(join(await instanceState170(this.core,item.id),filename),'utf8'));if(!['done','dismissed'].includes(r.state)){result.push({instanceId:item.id,name:item.name,state:r.state,step:r.step||(r.kind==='install'?'game':r.kind==='java'?'java':undefined),completed:r.completed||[],error:r.error,contentProvider:r.contentProvider,resumable:filename!=='setup-report.json'?r.schema===1:r.schema===2,kind:r.kind||'setup',active:([...this.scopes].some(s=>s.instanceId===item.id)&&r.state==='running')||this.core.jobs.some(j=>j.instanceId===item.id&&j.state==='running')});break;}}catch(e){if(e.code!=='ENOENT'){result.push({instanceId:item.id,name:item.name,state:'failed',completed:[],resumable:false,error:'安装记录无法读取，请在实例设置检查。'});break;}}}}return result;}
 async repairSetup(id){return this.exclusive(async()=>{const {dir,item}=await this.core.metadata(id);await this.core.requireStopped(dir);const pending=(await this.pending()).find(p=>p.instanceId===id);if(!pending||pending.resumable)throw Error('此任务可以直接继续，请刷新任务中心。');await mkdir(join(dir,'.amber-setup'),{recursive:true});for(const name of ['setup-report.json','content-task.json','download-task.json']){try{await copyFile(join(dir,name),join(dir,'.amber-setup',Date.now()+'-'+name));await atomicJson(join(dir,name),{state:'done',note:'原始记录已保留，按当前配置修复'});}catch(e){if(e.code!=='ENOENT')throw e;}}const record={schema:2,state:'running',step:'java',input:{game:item.game,loader:'vanilla',threads:8},completed:[],startedAt:new Date().toISOString()};await atomicJson(join(dir,'setup-report.json'),record);this.lastSetup=id;return this.runPlan(id,record);},id);}
 async dismissContent(id){return this.exclusive(async()=>{const {dir}=await this.core.metadata(id);await this.core.requireStopped(dir);const path=join(await instanceState170(this.core,id),'content-task.json'),record=JSON.parse(await readFile(path,'utf8'));if(this.core.external)await recoverModUpdate(dir,await contentState170(this.core,dir));else await recoverInstance(dir);record.state='dismissed';record.finishedAt=new Date().toISOString();await atomicJson(path,record);},id);}
 async startContent(id,plan,kind='content'){return this.exclusive(async()=>{if((await this.pending()).some(p=>p.instanceId===id))throw Error('此实例还有未完成的安装，请先到任务中心继续。');this.lastSetup=id;const {dir,item}=await this.core.metadata(id);await this.core.requireStopped(dir);const mcim=kind==='content'&&plan.contentProvider===mcimProvider180;const pinned=kind==='content'&&(mcim||cfVersion(plan.rootVersionId)||bundledContentId(plan.rootVersionId));const r={schema:1,kind,...(mcim?{contentProvider:mcimProvider180}:{}),...(pinned?{approvedFiles:pinnedContentIdentity(plan)}:{}),state:'running',step:'content',game:item.game,loader:item.loader,versionId:kind==='pack'?plan.versionId:plan.rootVersionId,optional:plan.selectedOptional||[],excludedRequired:plan.excludedRequired||[],completed:[],startedAt:new Date().toISOString()};await atomicJson(join(await instanceState170(this.core,id),'content-task.json'),r);return this.runContent(id,r,pinned?plan:undefined);},id);}
 async runContent(id,r,reviewedPlan){if(r.kind==='guided-addon')return this.guided.runAddon(id,r);const {dir,item}=await this.core.metadata(id);await this.core.requireStopped(dir);if(r.schema!==1||!['content','pack'].includes(r.kind)||typeof r.versionId!=='string'||!/^[-\w]{1,100}$/.test(r.versionId)||r.game!==item.game||r.loader!==item.loader)throw Error('内容恢复计划与当前实例不匹配，请检查版本设置。');const save=async()=>atomicJson(join(await instanceState170(this.core,id),'content-task.json'),r);r.state='running';delete r.error;await save();try{this.checkCancelled();let job;if(r.kind==='pack')job=await this.installPack(id,r.versionId);else{const plan=reviewedPlan||await this.content.preview(id,r.versionId,r.optional,r.excludedRequired||[],false,r.contentProvider);
    const curseForge=r.contentProvider===mcimProvider180||cfVersion(r.versionId);
    if((curseForge||bundledContentId(r.versionId))&&
       (plan.contentProvider!==r.contentProvider||pinnedContentIdentity(plan)!==r.approvedFiles))throw Error(
        curseForge?'The approved CurseForge files changed. Open the official file page or preview again.':
        'The bundled catalogue files changed. Review the selection again.');
    this.checkCancelled();job=await this.wait(await this.content.install(id,plan.id));}this.checkCancelled();r.state='done';r.completed=['content'];return job||{state:'done'};}catch(e){r.state=this.cancelled?'cancelled':'failed';r.error=e.message;throw e;}finally{r.finishedAt=new Date().toISOString();await save();}}
 async runPlan(id,record,afterSetup){
  const {dir,item}=await this.core.metadata(id);await this.core.requireStopped(dir);const input=record.input;if(record.roomSync&&!afterSetup)throw Error('Room synchronization needs fresh confirmation / 房间同步需要重新确认');
  if(!input||input.game!==item.game||!['vanilla','quilt','fabric','forge','neoforge','liteloader','optifine'].includes(input.loader)||!Number.isInteger(input.threads)||input.threads<1||input.threads>128)throw Error('安装计划已损坏，请在版本设置中检查。');
  const optifinePath=record.optifine?join(dir,'.amber-setup','optifine.jar'):null;
  if(optifinePath&&await digest(optifinePath)!==record.optifine)throw Error('保留的 OptiFine 安装器缺失或被修改，请重新选择官方安装器。');
  const completed=new Set(record.completed||[]),save=()=>atomicJson(join(dir,'setup-report.json'),record);
  const step=async(key,fn)=>{this.checkCancelled();if(completed.has(key))return;record.step=key;await save();await this.wait(await fn());this.checkCancelled();completed.add(key);record.completed=[...completed];await save();};
  record.state='running';delete record.error;await save();
  try{
   if(record.upgrade&&!await lstat(join(dir,'.amber-setup','upgrade.json')).then(stat=>stat.isFile(),error=>{if(error.code==='ENOENT')return false;throw error;})){
    throw Error('Upgrade snapshot missing; preview again and create a new instance / 升级快照缺失，请重新预览并创建实例');
   }
   if(record.guided){if(completed.has('loader')&&(item.loader!==input.loader||item.loaderVersion!==input.version))throw Error(g('changedTarget'));await this.guided.recheck(record.guided);if(record.guided.target.game!==input.game||record.guided.target.loader!==input.loader||record.guided.target.version!==input.version)throw Error(g('changedTarget'));}
   await step('java',()=>this.core.prepareJava(id));
   if(input.loader==='optifine')await step('loader',()=>installOptifine(this.core,id,optifinePath));
   else if(input.loader!=='vanilla')await step('loader',()=>this.core.configureLoader(id,input.loader,input.version));
   if(input.liteVersion)await step('lite',()=>configureLiteOverlay(this.core,id,input.liteVersion));
   await step('game',()=>this.core.install(id,{threads:this.core.downloadThreads||input.threads}));
   if(input.addOptifine)await step('optifine',()=>importOptifine(this.core,id,optifinePath));
   if(record.manifest)await step('migration',async()=>{const report=await this.migrateInner(id,record.manifest,record.migration174);record.migrationSummary174={installed:report.results.filter(r=>r.state==='installed').length,skipped:report.results.filter(r=>r.state==='skipped').length,failed:report.results.filter(r=>r.state==='failed').length,cancelled:!!report.cancelled};});
   if(record.localPack)await step('content',()=>this.localPacks.install(id,record.localPack,this.setupSignal));
   else if(record.packVersion)await step('content',()=>this.installPack(id,record.packVersion));
   else if(record.guided){
    await step('mods',()=>this.guided.installGroup(id,record.guided,'mod'));
    await step('resources',()=>this.guided.installGroup(id,record.guided,'resourcepack'));
    await step('shaders',()=>this.guided.installGroup(id,record.guided,'shader'));
    await step('visualSettings',()=>this.guided.configureVisuals(id,record.guided));
   }
   else if(afterSetup)await step('content',()=>afterSetup(item));
   if(record.upgrade)await step('upgrade',()=>applyUpgrade140(dir));
   this.checkCancelled();record.state='done';record.step='done';this.resumes.delete(id);
  }catch(e){record.state=this.cancelled?'cancelled':'failed';record.error=e.message;throw Error(`实例“${item.name}”已保留，可在任务中心继续安装。${e.message}`);}
  finally{record.finishedAt=new Date().toISOString();await save();}
  return {...(await this.core.metadata(id)).item,...(record.migrationSummary174?{migrationSummary174:record.migrationSummary174}:{})};
 }
 async wait(result){if(!result?.id||!result.state)return result;while(true){const job=this.core.jobs.find(j=>j.id===result.id);if(!job)throw Error('任务记录丢失。');if(job.state==='done')return job;if(job.state!=='running')throw Error(job.error||'任务已取消。');await new Promise(r=>setTimeout(r,150));}}
 async choices(game,type){if(!this.core.catalog)await this.core.versions();if(!this.core.catalog.some(v=>v.id===game))throw Error('未知 Minecraft 版本。');return type==='vanilla'||type==='optifine'?[]:type==='quilt'?quiltVersions(game,this.core.fetcher):type==='fabric'?fabricVersions(game,this.core.fetcher):type==='liteloader'?liteVersions(game,this.core.fetcher):loaderVersions(game,type,this.core.fetcher);}
 async create(input,optifinePath,manifest,afterSetup,guided,localPack,onCreated,migration174){return this.exclusive(async()=>{this.lastSetup=null;
  if(!this.core.catalog)await this.core.versions();
  if(!Number.isInteger(input.threads)||input.threads<1||input.threads>128)throw Error('并发数应为 1–128');
  if(!['vanilla','quilt','fabric','forge','neoforge','liteloader','optifine'].includes(input.loader))throw Error('不支持的加载器组合。');
  if(input.liteVersion&&(!['forge','optifine'].includes(input.loader)||!canCombine(input.game,[input.loader],'liteloader')))throw Error('所选历史加载器组合不兼容');
  if(input.liteVersion&&!(await this.choices(input.game,'liteloader')).some(v=>v.version===input.liteVersion))throw Error('请选择兼容的 LiteLoader 版本');
  if(input.addOptifine&&input.loader!=='forge')throw Error('OptiFine 组合目前仅支持 Forge');
  if((input.loader==='optifine'||input.addOptifine)&&!optifinePath)throw Error('请选择官方 OptiFine 安装器。');
  if(!['vanilla','optifine'].includes(input.loader)&&!(await this.choices(input.game,input.loader)).some(v=>v.version===input.version))throw Error('请选择兼容的加载器版本。');
  if(optifinePath&&optifineGame(await readFile(optifinePath))!==input.game)throw Error('所选 OptiFine 不适配目标 Minecraft 版本');
  if(guided)await this.guided.recheck(guided);
  this.checkCancelled();this.lastSetup=null;const item=await this.core.createInstance(input,{roomSyncRequired:!!onCreated}),dir=await this.core.instancePath(item.id);this.lastSetup=item.id;
  const record={schema:2,state:'running',roomSync:!!onCreated,input:Object.fromEntries(['game','loader','version','liteVersion','addOptifine','threads'].map(k=>[k,input[k]])),manifest:manifest?validateManifest(manifest):null,packVersion:input.packVersion||null,startedAt:new Date().toISOString(),completed:[]};
  if(migration174)record.migration174=migration174;
  if(guided){record.guided=guided;record.kind='guided';await atomicJson(join(dir,'guided-plan.json'),guided);await atomicJson(join(dir,'launch-preferences.json'),{accountId:null,memory:guided.memory});}
  if(optifinePath){await mkdir(join(dir,'.amber-setup'),{recursive:true});const cached=join(dir,'.amber-setup','optifine.jar');await copyFile(optifinePath,cached);record.optifine=await digest(cached);}
  if(localPack){record.localPack=this.localPacks.describe(localPack);if(localPack.upgrade)record.upgrade=true;await atomicJson(join(dir,'setup-report.json'),record);try{await this.localPacks.retain(dir,localPack);if(localPack.upgrade){await retainUpgrade140(this.core,dir,localPack.upgrade);}}catch(e){record.state='failed';record.error=e.message;await atomicJson(join(dir,'setup-report.json'),record);throw e;}}
  await atomicJson(join(dir,'setup-report.json'),record);
  await onCreated?.(item);
  const run=()=>this.runPlan(item.id,record,afterSetup);this.resumes.set(item.id,run);return run();
 },'new:'+(typeof input.requestKey==='string'&&/^[a-f0-9-]{36}$/.test(input.requestKey)?input.requestKey:crypto.randomUUID()));}
 async export(id,{signal}={}){const {dir,item}=await this.core.metadata(id);await this.core.requireStopped(dir);const files=await this.content.list(id),manifest=await this.content.manifest(dir),mods=[];
  for(const row of files.filter(f=>f.type==='mod')){signal?.throwIfAborted();const saved=manifest.files.find(f=>f.relative===row.relative.replace(/\.disabled$/,''));let projectId=null,reason='';try{if(row.missing)throw Error('源文件缺失');const hash=await digest(safePath(dir,row.relative));if(saved?.hash===hash)projectId=saved.projectId;else projectId=(await this.content.api(`version_file/${hash}?algorithm=sha1`,{signal})).project_id;if(!projectId)throw Error('Modrinth 未识别此文件');}catch(e){reason=e.message;}mods.push({provider:'modrinth',projectId,versionId:saved?.versionId,version:row.version,title:row.title,enabled:row.enabled,reason});}
  signal?.throwIfAborted();return validateManifest({format:'amber-mod-list',schema:1,source:`${item.name} · ${item.game}`,mods});
 }
 async migrate(id,manifest,prepared){return this.exclusive(()=>this.migrateInner(id,manifest,prepared),id);}
 async migrateInner(id,input,prepared){const manifest=validateManifest(input),{dir,item}=await this.core.metadata(id);await this.core.requireStopped(dir);if(prepared&&(prepared.target.game!==item.game||prepared.target.loader!==item.loader||prepared.target.loaderVersion&&prepared.target.loaderVersion!==item.loaderVersion))throw Error('来源、目标或内容已变化，请重新预览。');const report={schema:1,source:manifest.source,target:`${item.name} · ${item.game} / ${item.loader}`,startedAt:new Date().toISOString(),results:[]},disabled=[];
  try{for(const [index,mod] of manifest.mods.entries()){if(this.cancelled){report.cancelled=true;break;}const approved=prepared?.rows[index],row={title:mod.title,projectId:mod.projectId,previousVersion:mod.version,state:'skipped',category:approved?.status};report.results.push(row);if(approved&&approved.status!=='matched'){row.reason=approved.reason;continue;}if(!mod.projectId){row.reason=mod.reason||'无法识别 Modrinth 项目';continue;}
   try{const versions=await this.content.versions(id,mod.projectId);this.checkCancelled();if(!versions.length){row.reason='目标 Minecraft / 加载器没有兼容版本';continue;}const selected=versions.find(v=>v.id===(approved?.versionId||mod.versionId))||(!prepared&&!manifest.strict?versions[0]:null);if(!selected)throw Error('Required shared version unavailable / 指定共享版本不可用');const plan=await this.content.preview(id,selected.id);this.checkCancelled();if(approved&&filesStamp174(plan.files)!==filesStamp174(approved.files))throw Error('依赖或版本信息已变化，请重新预览。');const job=await this.wait(await this.content.install(id,plan.id));row.state='installed';row.version=selected.version_number;if(!mod.enabled)disabled.push(mod.projectId);}
   catch(e){row.reason=e.message;row.state=prepared?'failed':'skipped';if(this.cancelled||/取消|cancelled|canceled|abort/i.test(e.message)){row.state='cancelled';report.cancelled=true;break;}}
   await atomicJson(join(await instanceState170(this.core,id),'migration-report.json'),report);
  }
  if(this.cancelled)report.cancelled=true;
  if(report.cancelled)for(const mod of manifest.mods.slice(report.results.length))report.results.push({title:mod.title,projectId:mod.projectId,state:'cancelled',reason:'任务已取消，未执行'});
  if(report.cancelled){for(const row of report.results)if(row.state==='installed'&&disabled.includes(row.projectId))row.note='迁移已取消，停用状态尚未应用，请检查已安装内容。';}
  else {
  // Preserve disabled roots only when no enabled installed project requires them.
  const installed=await this.content.manifest(dir),required=new Set();
  for(const f of installed.files.filter(f=>!disabled.includes(f.projectId)))for(const d of f.dependencies||[])if(d.dependency_type==='required'){if(d.project_id)required.add(d.project_id);if(d.version_id){const dep=installed.files.find(x=>x.versionId===d.version_id);if(dep)required.add(dep.projectId);}}
  let changed=true;while(changed){changed=false;for(const f of installed.files.filter(f=>required.has(f.projectId)))for(const d of f.dependencies||[])if(d.dependency_type==='required'){const target=d.project_id||installed.files.find(x=>x.versionId===d.version_id)?.projectId;if(target&&!required.has(target)){required.add(target);changed=true;}}}
  const pending=new Set(disabled.filter(p=>!required.has(p)));
  // Disable consumers before their dependencies, independent of manifest order.
  let progressed=true;while(progressed&&pending.size){progressed=false;for(const project of pending){const f=installed.files.find(f=>f.projectId===project);if(!f||f.enabled===false){pending.delete(project);progressed=true;continue;}const consumers=installed.files.filter(c=>c!==f&&c.enabled!==false&&(c.dependencies||[]).some(d=>d.dependency_type==='required'&&(d.version_id?d.version_id===f.versionId:d.project_id===project)));if(consumers.length)continue;await this.content.toggle(id,f.relative);f.enabled=false;pending.delete(project);progressed=true;}}
  for(const project of new Set(disabled))if(required.has(project)||pending.has(project)){const row=report.results.find(r=>r.projectId===project);if(row)row.note=required.has(project)?'被其他已启用模组依赖，保持启用':'循环依赖无法逐项停用，保持启用';}
  }
  }finally{report.finishedAt=new Date().toISOString();await atomicJson(join(await instanceState170(this.core,id),'migration-report.json'),report);}if(manifest.strict&&report.results.some(r=>r.state!=='installed'))throw Error('Shared environment incomplete; see migration report / 共享环境未完成，请查看迁移报告并重试');return report;
 }
 async report(id){try{return JSON.parse(await readFile(join(await instanceState170(this.core,id),'migration-report.json'),'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
}
