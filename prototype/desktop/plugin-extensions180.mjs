import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {check} from './plugin-kit/package.mjs';
import {bundledCataloguePermission,publishBundledCatalogue} from './plugin-catalogue180.mjs';
function label(value,limit){
 check(typeof value==='string' && value.trim() && value.length<=limit && !/[\u0000-\u001f]/.test(value),'Invalid label');
 return value;
}
export function capability(method){
 if(['tasks.start','tasks.update','tasks.finish','tasks.wait'].includes(method))return 'tasks.create';
 return method.startsWith('storage.')?'storage':method;
}
export function extensionsCall(r,method,value,runs,signal){
 const {jobs,sources}=r;
 switch(method){
 case 'tasks.start':{
  const title=label(value,96);check(jobs.size<4,'Task capacity exceeded');
  const id=randomUUID();jobs.set(id,{id,title,percent:0});return id;
 }
 case 'tasks.update':{
  const job=jobs.get(value?.id);check(job,'CANCELLED');
  check(Number.isInteger(value.percent)&&value.percent>=job.percent&&value.percent<=100,'Invalid progress');
  job.percent=value.percent;return null;
 }
 case 'tasks.wait':{
  check(jobs.has(value?.id),'CANCELLED');
  check(Number.isSafeInteger(value.ms)&&value.ms>=100&&value.ms<=1000,'Invalid task delay');
  return delay(value.ms,null,{signal}).then(()=>{check(jobs.has(value.id),'CANCELLED');return null;});
 }
 case 'tasks.finish':check(jobs.delete(value),'CANCELLED');return null;
 case 'plugins.message':{
  const target=runs.get(value?.target);check(target?.grants.includes('plugins.message'),'Recipient unavailable');
  check(value.body!==undefined&&Buffer.byteLength(JSON.stringify(value.body))<=8192,'MESSAGE_LIMIT');
  target.win.webContents.send('plugin:event',{type:'plugins.message',value:{from:r.id,body:value.body}});return null;
 }
 case 'content.catalogue':return publishBundledCatalogue(r,value);
 case 'content.provide':{
  const ext=r.pkg.manifest.extensions.find(e=>e.id===value?.extension&&e.point==='content');
  check(ext&&Array.isArray(value.entries)&&value.entries.length<=64,'Invalid provider');
  const entries=value.entries.map(e=>{
   check(typeof e?.projectId==='string'&&/^(?:[A-Za-z0-9]{8}|cf-[1-9][0-9]{0,9})$/.test(e.projectId),'Invalid project ID');
   return {id:e.projectId,title:label(e.title,96)};
  });
  check(new Set(entries.map(e=>e.id)).size===entries.length,'Duplicate project');
  sources.set(ext.id,{extension:ext,entries});return null;
 }
 default:throw Error('Unknown extension operation');
 }
}
export function cancelExtensionTask(r,id){
 check(r?.grants.includes('tasks.create')&&r.jobs.delete(id),'Unknown task');
 r.win.webContents.send('plugin:event',{type:'tasks.cancelled',value:{id}});
}
export function extensionState(runs){
 const sources=[],tasks=[];
 for(const r of runs.values()){
  for(const s of r.sources.values()){
   if(r.grants.includes(s.projects?bundledCataloguePermission:'content.provide')){
    sources.push({owner:r.id,extension:s.extension,entries:s.entries});
   }
  }
  if(r.grants.includes('tasks.create'))for(const j of r.jobs.values())tasks.push({owner:r.id,...j});
 }
 return {sources,tasks};
}
