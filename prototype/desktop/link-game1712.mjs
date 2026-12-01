import {mkdir,readFile,writeFile,rename,unlink,lstat,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {officialLinkSymbols} from './link-mappings1712.mjs';
import {atomic} from './plugin-store.mjs';

export function validLinkCommand(command){
 return typeof command==='string'&&command.startsWith('/')&&command.length<=256&&!/[\r\n\0]/.test(command);
}

export class LinkGame {
 constructor(root){this.root=root;this.pending=new Map();}
 async args(item,install,sessionId,meta,java){
  if(!install||Number(java.major)<8)return [];
  const fabric=item.game==='1.21.1'&&String(item.loader).toLowerCase()==='fabric';
  const jar=join(install,fabric?'Fabric-1.21.1.jar':'AmberLink-client.jar');
  try{if(!(await lstat(jar)).isFile()||(await realpath(jar)).toLowerCase()!==jar.toLowerCase())return [];}catch{return [];}
  const folder=join(this.root,sessionId);
  if(!fabric&&meta.downloads?.client_mappings){
   const names=await officialLinkSymbols(join(this.root,'symbol-cache'),meta.downloads.client_mappings);
   await mkdir(folder,{recursive:true});await writeFile(join(folder,'names.properties'),Object.entries(names).map(([k,v])=>k+'='+v).join('\n'));
  }
  return [(fabric?'-Dfabric.addMods=':'-javaagent:')+jar,'-Damberlink.session='+folder];
 }
 async request(session,operation,command,valid,query={}){
  if(!session?.linkAdapter||session.state!=='running'||!session.child||session.child.exitCode!==null||!/^[a-f0-9-]{36}$/.test(session.id))throw Error('Game adapter unavailable');
  if(this.pending.has(session.id))throw Error('BUSY');
  let viewport={};
  if(operation==='map'&&query.view!==undefined){
   if(query.view==='position')viewport={view:'position'};
   else{
    const step=Number(query.step),cx=Number(query.cx),cz=Number(query.cz);
    if(query.view!=='terrain'||![1,2,4,8,16,32,64].includes(step)||![cx,cz].every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=30000000))throw Error('Invalid map viewport');
    viewport={view:'terrain',step,cx,cz};
   }
  }
  const dir=join(this.root,session.id),id=randomUUID(),permit=join(dir,id+'.permit'),output=join(dir,id+'.json');
  const record={permit,operation,revoked:false};this.pending.set(session.id,record);const check=()=>{valid();if(record.revoked||session.state!=='running')throw Error('REVOKED');};
  try{
   await mkdir(dir,{recursive:true});check();await atomic(permit,true,check);
   const expires=Date.now()+1800;
   if(session.linkAdapter==='properties'){
    const tmp=join(dir,id+'.request');await writeFile(tmp,['id='+id,'operation='+operation,'expires='+expires,'command='+Buffer.from(command||'').toString('base64'),...Object.entries(viewport).map(([k,v])=>k+'='+v)].join('\n'));
    check();await rename(tmp,join(dir,'request.properties'));
   }else await atomic(join(dir,'request.json'),{id,operation,command,expires,...viewport},check);
   for(let attempt=0;attempt<25;attempt++){await delay(100);check();try{
    if((await lstat(output)).size>60000)throw Error('Output limit');
    const data=JSON.parse(await readFile(output,'utf8'));check();return data;
   }catch(e){if(e.code!=='ENOENT')throw e;}}
   throw Error('Game adapter timed out');
  }finally{record.revoked=true;await Promise.all([permit,output,join(dir,'request.json'),join(dir,'request.properties'),join(dir,id+'.request')].map(p=>unlink(p).catch(()=>{})));this.pending.delete(session.id);}
 }
 async revoke(){for(const r of this.pending.values()){r.revoked=true;await unlink(r.permit).catch(()=>{});}}
}
