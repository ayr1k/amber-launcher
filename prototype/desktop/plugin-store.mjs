// SPDX-License-Identifier: MPL-2.0
import {mkdir,readFile,writeFile,rename,unlink,lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {validate,fromFile,check} from './plugin-kit/package.mjs';
import {isBulkFile,verifyBulk,packBulk,inspectBulk} from './plugin-kit/bulk.mjs';
export async function atomic(path,data,guard=()=>{}){
 const tmp=path+'.'+randomUUID()+'.tmp';
 try{await writeFile(tmp,JSON.stringify(data),{flag:'wx',mode:0o600});guard();await rename(tmp,path);}
 finally{await unlink(tmp).catch(()=>{});}
}
export async function optional(path,fallback){
 try{return JSON.parse(await readFile(path,'utf8'));}catch(e){if(e.code==='ENOENT')return fallback;throw e;}
}
export class PluginStore{
 constructor(root){this.root=root;this.registry={};this.queue=Promise.resolve();}
 async open(){
  await mkdir(this.root,{recursive:true});
  const rows=await optional(join(this.root,'installed.json'),{});
  check(rows&&typeof rows==='object'&&!Array.isArray(rows)&&Object.keys(rows).length<=32,'Invalid plugin registry');
  for(const [id,row] of Object.entries(rows)){
   check(/^[a-z][a-z0-9-]{0,47}$/.test(id)&&row?.current?.manifest?.id===id&&typeof row.enabled==='boolean'&&Array.isArray(row.grants),'Invalid installed identity');
  }
  this.registry=Object.assign(Object.create(null),rows);
 }
 update(fn){
  const task=this.queue.then(async()=>{
   const copy=Object.assign(Object.create(null),structuredClone(this.registry));
   const result=await fn(copy);await atomic(join(this.root,'installed.json'),copy);this.registry=copy;return result;
  });this.queue=task.catch(()=>{});return task;
 }
 async installPath(source,folder,expected,signal){
  const tmp=join(this.root,randomUUID()+'.incoming'),packed=tmp+'.pkg';
  try{
   let path=source;
   if(folder){const has=await lstat(join(source,'bulk.bin')).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e;});
    if(!has){const {fromFolder}=await import('./plugin-kit/package.mjs');return this.install(await fromFolder(source),source,true,expected);}
    await packBulk(source,packed);path=packed;
   }
   if(!await isBulkFile(path))return this.install(await fromFile(path),source,folder,expected);
   const info=await verifyBulk(path,tmp,signal);signal?.throwIfAborted();
   return await this.install(info.pkg,source,folder,expected,{...info,tmp,signal});
  }finally{await Promise.all([tmp,packed].map(f=>unlink(f).catch(e=>{if(e.code!=='ENOENT')throw e;})));}
 }
 async install(pkg,source,folder=false,expected=null,bulk=null){
  validate(pkg);const {id}=pkg.manifest;
  check(!expected||id===expected,'Plugin ID changed');
  const digest=bulk?.digest||createHash('sha256').update(JSON.stringify(pkg)).digest('hex');
  return this.update(async rows=>{
   const old=rows[id];
   check(expected?!!old:!old,expected?'Plugin missing':'Already installed; choose Replace');
   check(old||Object.keys(rows).length<32,'Plugin limit exceeded');
   const item={digest,source,folder,manifest:pkg.manifest};
   if(bulk){bulk.signal?.throwIfAborted();item.header=bulk.signature;await rename(bulk.tmp,join(this.root,digest+'.amberplugin'));}
   else await atomic(join(this.root,digest+'.amberplugin'),pkg);
   rows[id]={current:item,previous:old?.current??null,enabled:false,grants:[],settings:old?.settings||{}};return id;
  });
 }
 async load(item){
  check(/^[a-f0-9]{64}$/.test(item.digest),'Invalid revision');
  if(item.header)return (await inspectBulk(join(this.root,item.digest+'.amberplugin'),item.header)).meta.shell;
  const pkg=await fromFile(join(this.root,item.digest+'.amberplugin'));
  check(createHash('sha256').update(JSON.stringify(pkg)).digest('hex')===item.digest,'Changed package');
  return pkg;
 }
 async rollback(id){
  return this.update(async rows=>{
   const row=rows[id];check(row?.previous,'No previous revision');
   const previous=row.previous;
   if(previous.header){
    check(/^[a-f0-9]{64}$/.test(previous.digest),'Invalid revision');
    const verified=await verifyBulk(join(this.root,previous.digest+'.amberplugin'));
    check(verified.digest===previous.digest&&verified.signature===previous.header,'Changed previous revision');
   }else await this.load(previous);
   rows[id]={...row,current:previous,previous:row.current,grants:[],enabled:false};
  });
 }
 async collect(){
  // Called only by serialized manager operations, never during installation.
  const keep=new Set(Object.values(this.registry).flatMap(r=>[r.current.digest,r.previous?.digest]));
  const {readdir}=await import('node:fs/promises');
  for(const file of await readdir(this.root))if(/^[a-f0-9]{64}\.amberplugin$/.test(file)&&!keep.has(file.slice(0,64)))await unlink(join(this.root,file));
 }
}
