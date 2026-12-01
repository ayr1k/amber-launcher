// SPDX-License-Identifier: MPL-2.0
import {mkdir,readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {validate,fromFile,check} from './plugin-kit/package.mjs';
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
 async install(pkg,source,folder=false,expected=null){
  validate(pkg);const {id}=pkg.manifest;
  check(!expected||id===expected,'Plugin ID changed');
  const digest=createHash('sha256').update(JSON.stringify(pkg)).digest('hex');
  return this.update(async rows=>{
   const old=rows[id];
   check(expected?!!old:!old,expected?'Plugin missing':'Already installed; choose Replace');
   check(old||Object.keys(rows).length<32,'Plugin limit exceeded');
   const item={digest,source,folder,manifest:pkg.manifest};
   await atomic(join(this.root,digest+'.amberplugin'),pkg);
   rows[id]={current:item,previous:old?.current??null,enabled:false,grants:[],settings:old?.settings||{}};return id;
  });
 }
 async load(item){
  check(/^[a-f0-9]{64}$/.test(item.digest),'Invalid revision');
  const pkg=await fromFile(join(this.root,item.digest+'.amberplugin'));
  check(createHash('sha256').update(JSON.stringify(pkg)).digest('hex')===item.digest,'Changed package');
  return pkg;
 }
 async collect(){
  // Called only by serialized manager operations, never during installation.
  const keep=new Set(Object.values(this.registry).flatMap(r=>[r.current.digest,r.previous?.digest]));
  const {readdir}=await import('node:fs/promises');
  for(const file of await readdir(this.root))if(/^[a-f0-9]{64}\.amberplugin$/.test(file)&&!keep.has(file.slice(0,64)))await unlink(join(this.root,file));
 }
}
