// SPDX-License-Identifier: MPL-2.0
import {createServer} from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {join} from 'node:path';
import {readFile,lstat,realpath,unlink} from 'node:fs/promises';
import {atomic,optional} from './plugin-store.mjs';

import {LinkPhone} from './link-phone.mjs';
export class AmberLinkHost {
 constructor({directory,preferences,handlers,port,uninstall,onRevoke}) {
  Object.assign(this,{directory,preferences,handlers,uninstall,onRevoke});
  this.phone=port?new LinkPhone(this,port):null;
  this.queue=Promise.resolve();this.server=null;this.epoch=0;
 }
 async installation() {
  if(!this.directory)return null;
  try{
   const root=await realpath(this.directory);
   if(root.toLowerCase()!==this.directory.toLowerCase())return null;
   for(const name of ['install.id','AmberLink.exe','Uninstall.exe']){
    const file=await lstat(join(root,name));
    if(!file.isFile()||file.isSymbolicLink())return null;
   }
   const id=(await readFile(join(root,'install.id'),'utf8')).trim();
   return /^[a-f0-9-]{36}$/i.test(id)?id:null;
  }catch(e){if(e.code==='ENOENT')return null;throw e;}
 }
 async state(){
  const id=await this.installation();
  const config=id?await optional(this.preferences,null):null;
  return {installed:!!id,phone:id&&this.phone?await this.phone.state():null,capabilities:Object.keys(this.handlers),grants:id&&config?.id===id?config.grants.filter(k=>Object.hasOwn(this.handlers,k)):[]};
 }
 manage(action,key,enabled){
  const task=this.queue.then(async()=>{
   const id=await this.installation(),state=await this.state();
   if(action==='state')return state;
   if(!id)throw Error('AmberLink is not installed / 未安装 AmberLink');
   if(action==='grant'||action==='grant-all'){
    const grants=new Set(action==='grant-all'?state.capabilities:state.grants);
    if(action==='grant'){
     if(!Object.hasOwn(this.handlers,key)||typeof enabled!=='boolean')throw Error('Invalid capability');
     if(enabled)grants.add(key);else grants.delete(key);
    }
    await atomic(this.preferences,{id,grants:[...grants]});
    this.epoch++;if(action==='grant'&&!enabled)await this.onRevoke?.();
    if(grants.size)await this.start(id);else await this.stop();
   }else if(action==='pairing'){
    await this.phone.invite(id);
   }else if(action==='cancel-pairing'){this.phone.offer=null;
   }else if(action==='forget-phone'){await this.phone.forget();
   }else if(action==='uninstall'){
    if(await this.uninstall.confirm()){
     this.phone?.close();
     await atomic(this.preferences,{id,grants:[]});await this.stop();
     await this.uninstall.run(join(this.directory,'Uninstall.exe'));
    }
   }else throw Error('Unknown Link setting');
   return this.state();
  });
  this.queue=task.catch(()=>{});return task;
 }
 async restore(){
  const state=await this.state();
  const id=await this.installation();
  if(state.grants.length)await this.start(id);
  if(id&&state.phone?.paired)await this.phone.start(id);
 }
 async invalidatePhone(){this.epoch++;await this.onRevoke?.();}
 async phoneRequest(action,args,id){
  if(!Object.hasOwn(this.handlers,action)||this.installId!==id||!this.server)throw Error('DENIED');
  const write=typeof this.handlers[action]!=='function',url=new URL('http://127.0.0.1:'+this.server.address().port+'/'+action);
  if(!write&&action==='playtime.read'&&typeof args.group==='string')url.searchParams.set('group',args.group);
  if(action==='map.read')for(const key of ['view','cx','cz','step']){
   if(Object.hasOwn(args,key))url.searchParams.set(key,String(args[key]));
  }
  const res=await fetch(url,{method:write?'POST':'GET',headers:{Authorization:'Bearer '+this.secret,'X-Link-Generation':String(this.phone.generation)},body:write?JSON.stringify(args):undefined,signal:AbortSignal.timeout(7500)});
  if(res.status===403)throw Error('DENIED');if(!res.ok)throw Error('UNAVAILABLE');return res.json();
 }
 async start(id){
  if(this.server&&this.installId===id)return;
  await this.stop();
  const secret=randomBytes(32).toString('hex');
  const server=createServer({maxHeaderSize:2048,requestTimeout:5000},async(req,res)=>{
   const deny=(status)=>{res.writeHead(status);res.end();};
   try{
    const given=Buffer.from(req.headers.authorization||''),expected=Buffer.from('Bearer '+secret);
    if(given.length!==expected.length||!timingSafeEqual(given,expected))return deny(403);
    if(req.headers.origin||req.headers['transfer-encoding'])return deny(400);
    const size=Number(req.headers['content-length']||0);
    if(!Number.isSafeInteger(size)||size<0||size>4096)return deny(400);
    const route=new URL(req.url,'http://127.0.0.1'),capability=route.pathname.slice(1),epoch=this.epoch;
    if(!Object.hasOwn(this.handlers,capability)||id!==await this.installation()||!(await this.state()).grants.includes(capability))return deny(403);
    const handler=this.handlers[capability],write=typeof handler!=='function';
    if(req.method!==(write?'POST':'GET')||(!write&&size!==0))return deny(405);
    let input=Object.fromEntries(route.searchParams);if(write){const chunks=[];for await(const chunk of req)chunks.push(chunk);try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return deny(400);}}
    const valid=()=>{if(req.headers['x-link-generation']!==undefined&&req.headers['x-link-generation']!==String(this.phone?.generation))throw Error('Revoked');if(this.server!==server||this.epoch!==epoch)throw Error('Revoked');};
    valid();const result=write?await handler.run(input,valid):await handler(input,valid);
    if(this.server!==server||this.epoch!==epoch||id!==await this.installation())return deny(403);
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(result));
   }catch{deny(503);}
  });
  server.maxConnections=8;server.headersTimeout=5000;server.keepAliveTimeout=1000;
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
  this.server=server;this.installId=id;this.secret=secret;
  try{await atomic(join(this.directory,'session.json'),{protocol:1,id,port:server.address().port,token:secret});}
  catch(e){await this.stop();throw e;}
 }
 async stop(){
  this.epoch++;await this.onRevoke?.();const server=this.server;this.server=null;
  if(server){server.closeAllConnections();await new Promise(ok=>server.close(ok));
   await unlink(join(this.directory,'session.json')).catch(e=>{if(e.code!=='ENOENT')throw e;});}
 }
}
