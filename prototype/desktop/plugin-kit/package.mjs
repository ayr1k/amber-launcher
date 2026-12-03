// SPDX-License-Identifier: MPL-2.0
import {open,lstat,readdir,realpath} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {validateFields} from './settings.mjs';
export const sdk = 2;
export const permissions = ['libraries.read','instances.read','tasks.read','game.events','instances.launch','storage','notify','files.read','files.write','playtime.read','mods.events','assets.read','tasks.create','plugins.message','content.provide','content.catalogue'];
export const points = ['tool','instance','settings','command','navigation','home','content'];
export const packageLimit = 4 * 1024 * 1024;
const id = /^[a-z][a-z0-9-]{0,47}$/;
const extensions = /\.(?:js|json|txt|css|png|jpg|webp)$/;
const domain = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export function check(ok,message){if(!ok)throw Error(message);}
function plain(x){return x && typeof x==='object' && !Array.isArray(x);}
function label(x){return typeof x==='string' && x.trim() && x.length<=80 && !/[\p{C}]/u.test(x);}
function translations(x){return x===undefined||(plain(x)&&Object.entries(x).every(([locale,value])=>['zh-CN','en-US'].includes(locale)&&label(value)));}
function list(x,max){return Array.isArray(x)&&x.length<=max&&new Set(x).size===x.length;}
export function validPath(name){
 return typeof name==='string' && name.length<=140 && extensions.test(name) && name.split('/').every(s=>/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(s)&&!/[.]$/.test(s)&&!/^(con|aux|prn|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s));
}
export function validate(pkg){
 check(plain(pkg)&&pkg.format===1&&plain(pkg.manifest)&&plain(pkg.files),'Invalid .amberplugin envelope');
 const m=pkg.manifest;
 check(id.test(m.id)&&typeof m.id==='string'&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(m.id)&&label(m.name)&&translations(m.nameI18n)&&/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(m.version),'Invalid identity or version');
 check(Number.isInteger(m.sdk?.min)&&Number.isInteger(m.sdk.max)&&(m.sdk.minor===undefined||Number.isInteger(m.sdk.minor)&&m.sdk.minor>=0&&m.sdk.minor<=1)&&m.sdk.min>=1&&m.sdk.min<=sdk&&m.sdk.max>=m.sdk.min,'Incompatible SDK range');
 check(list(m.permissions,permissions.length)&&m.permissions.every(x=>permissions.includes(x)),'Unknown permission');
 check(list(m.domains,8)&&m.domains.every(x=>typeof x==='string'&&domain.test(x)&&!x.endsWith('.local')&&!x.endsWith('.localhost')),'Invalid HTTPS domain');
 check(list(m.extensions,32)&&m.extensions.every(x=>plain(x)&&points.includes(x.point)&&typeof x.id==='string'&&id.test(x.id)&&label(x.title)&&translations(x.titleI18n))&&new Set(m.extensions.map(x=>x.id)).size===m.extensions.length,'Invalid extension declaration');
 if(m.sdk.min===1)check(!m.permissions.some(p=>['assets.read','tasks.create','plugins.message','content.provide','content.catalogue'].includes(p))&&!m.extensions.some(e=>['navigation','content','home'].includes(e.point)),'SDK 2 required');
 if(m.sdk.min===2)check(!m.sdk.minor,'Incompatible SDK minor');
 validateFields(m);
 const files=Object.entries(pkg.files);
 check(files.length>0&&files.length<=64&&new Set(files.map(([n])=>n.toLowerCase())).size===files.length,'Invalid file count or duplicate name');
 let size=0;
 for(const [path,data] of files){
  check(validPath(path)&&typeof data==='string'&&data.length<=1024*1024&&Buffer.from(data,'base64').toString('base64')===data,'Invalid asset: '+path);
  const bytes=Buffer.from(data,'base64');
  if(path.endsWith('.png'))check(bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')),'Invalid PNG');
  else if(path.endsWith('.jpg'))check(bytes[0]===255&&bytes[1]===216,'Invalid JPEG');
  else if(path.endsWith('.webp'))check(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP','Invalid WebP');
  else {const source=new TextDecoder('utf-8',{fatal:true}).decode(bytes);if(path.endsWith('.json'))JSON.parse(source);}
  size+=data.length;
 }
 check(size<packageLimit&&Buffer.byteLength(JSON.stringify(pkg))<=packageLimit,'Package too large');
 check(validPath(m.entry)&&m.entry.endsWith('.js')&&Object.hasOwn(pkg.files,m.entry),'Missing JS entry');
 return pkg;
}
export async function bounded(path,limit){
 const stat=await lstat(path);
 check(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1&&stat.size<=limit,'Expected a bounded ordinary file');
 const f=await open(path,'r');
 try{
  const st=await f.stat();
  check(st.ino===stat.ino&&st.dev===stat.dev&&st.size<=limit,'File changed');
  const bytes=Buffer.alloc(st.size+1);let offset=0;
  while(offset<bytes.length){const {bytesRead}=await f.read(bytes,offset,bytes.length-offset);if(!bytesRead)break;offset+=bytesRead;}
  check(offset===st.size,'File changed');return bytes.subarray(0,offset);
 }finally{await f.close();}
}
export async function fromFolder(folder){
 const root=resolve(folder);
 check((await lstat(root)).isDirectory()&&await realpath(root)===root,'Select a real source folder');
 const manifest=JSON.parse(await bounded(join(root,'manifest.json'),32768)),files=Object.create(null);
 let count=0,total=0;
 async function walk(relative){
  const dir=join(root,relative);
  check(await realpath(dir)===dir,'Linked directory');
  const entries=await readdir(dir,{withFileTypes:true});
  for(const entry of entries){
   const name=relative?relative+'/'+entry.name:entry.name;
   if(name==='manifest.json'||manifest.sdk?.min===2&&name==='bulk.bin')continue;
   check(++count<=96&&!entry.isSymbolicLink()&&name.length<=140,'Too many entries or linked source');
   if(entry.isDirectory()){await walk(name);continue;}
   check(validPath(name)&&entry.isFile(),'Unexpected source file: '+name);
   const bytes=await bounded(join(root,name),768*1024);
   total+=bytes.length;check(total<=3*1024*1024,'Source too large');files[name]=bytes.toString('base64');
  }
 }
 await walk('');return validate({format:1,manifest,files});
}
export async function fromFile(path){return validate(JSON.parse(await bounded(path,packageLimit)));}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 runCLI().catch(error=>{console.error(error.message);process.exitCode=1;});
}
async function runCLI(){
 const [action,source,out]=process.argv.slice(2);
 if(action==='pack'&&source&&out){
  const bulk=await import('./bulk.mjs');const manifest=JSON.parse(await bounded(join(source,'manifest.json'),32768));
  if(manifest.sdk?.min===2&&await lstat(join(source,'bulk.bin')).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e;})){await bulk.packBulk(source,out);console.log('OK');}
  else {const bytes=JSON.stringify(await fromFolder(source));const f=await open(out,'wx');
  try{await f.writeFile(bytes);}finally{await f.close();}
  }
 }else if(action==='check'&&source){const bulk=await import('./bulk.mjs');if(await bulk.isBulkFile(source))await bulk.verifyBulk(source);else await fromFile(source);}else throw Error('node package.mjs pack SOURCE OUTPUT.amberplugin | check FILE.amberplugin');
 console.log('OK');
}
