import {mkdir,readFile,unlink,lstat,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {atomic} from './plugin-store.mjs';

export class LinkGame {
 constructor(root){this.root=root;this.pending=new Map();}
 async args(item,install,sessionId){
  if(!install||item.game!=='1.21.1'||String(item.loader).toLowerCase()!=='fabric')return [];
  const jar=join(install,'Fabric-1.21.1.jar');
  try{if(!(await lstat(jar)).isFile()||(await realpath(jar)).toLowerCase()!==jar.toLowerCase())return [];}catch{return [];}
  return ['-Dfabric.addMods='+jar,'-Damberlink.session='+join(this.root,sessionId)];
 }
 async request(session,operation,command,valid){
  if(!session?.linkAdapter||session.state!=='running'||!session.child||session.child.exitCode!==null||!/^[a-f0-9-]{36}$/.test(session.id))throw Error('Game adapter unavailable');
  if(this.pending.has(session.id))throw Error('BUSY');
  const dir=join(this.root,session.id),id=randomUUID(),permit=join(dir,id+'.permit'),output=join(dir,id+'.json');
  const record={permit,operation,revoked:false};this.pending.set(session.id,record);const check=()=>{valid();if(record.revoked||session.state!=='running')throw Error('REVOKED');};
  try{
   await mkdir(dir,{recursive:true});check();await atomic(permit,true,check);
   await atomic(join(dir,'request.json'),{id,operation,command,expires:Date.now()+1800},check);
   for(let attempt=0;attempt<25;attempt++){await delay(100);check();try{
    if((await lstat(output)).size>60000)throw Error('Output limit');
    const data=JSON.parse(await readFile(output,'utf8'));check();return data;
   }catch(e){if(e.code!=='ENOENT')throw e;}}
   throw Error('Game adapter timed out');
  }finally{record.revoked=true;await Promise.all([permit,output,join(dir,'request.json')].map(p=>unlink(p).catch(()=>{})));this.pending.delete(session.id);}
 }
 async revoke(){for(const r of this.pending.values()){r.revoked=true;await unlink(r.permit).catch(()=>{});}}
}
