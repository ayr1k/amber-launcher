import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,cp,rm,open,stat,readdir,truncate,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {PluginStore} from '../desktop/plugin-store.mjs';
import {bulkLimit,packBulk,readAsset} from '../desktop/plugin-kit/bulk.mjs';
import {createEngine} from '../src/plugins/engine.mjs';
import {extensionsCall,extensionState} from '../desktop/plugin-extensions180.mjs';
const kit=resolve('desktop/plugin-kit');
test('64 MiB offline installation, demand read, cancellation, rejected replacement and reclamation',async t=>{
 const root=await mkdtemp(join(tmpdir(),'amber-bulk-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const folder=join(root,'atlas'),file=join(root,'atlas.amberplugin'),s=new PluginStore(join(root,'store'));
 await s.open();await cp(join(kit,'examples/offline-atlas'),folder,{recursive:true});
 execFileSync(process.execPath,[join(kit,'generate-atlas.mjs'),folder]);const start=performance.now();
 await packBulk(folder,file);const id=await s.installPath(file,false,null);const current=s.registry[id].current;
 const p=join(s.root,current.digest+'.amberplugin');const fd=await open(join(folder,'bulk.bin'));const expected=Buffer.alloc(40);
 await fd.read(expected,0,40,65520);await fd.close();assert.equal(await readAsset(p,current.header,65520,40),expected.toString('base64'));
 const controller=new AbortController();setTimeout(()=>controller.abort(Error('CANCELLED')),15);
 await assert.rejects(s.installPath(file,false,id,controller.signal),/CANCELLED/);
 const bad=await open(file,'r+');await bad.write(Buffer.from([0]),0,1,(await bad.stat()).size-1);await bad.close();
 await assert.rejects(s.installPath(file,false,id),/checksum/);assert.deepEqual(s.registry[id].current,current);
 await truncate(join(folder,'bulk.bin'),bulkLimit+1);await assert.rejects(packBulk(folder,join(root,'too-large')),/too large/);
 const size=(await stat(p)).size;await s.update(rows=>{delete rows[id]});await s.collect();assert.deepEqual(await readdir(s.root),['installed.json']);
 t.diagnostic(JSON.stringify({assetBytes:bulkLimit,containerBytes:size,elapsedMs:Math.round(performance.now()-start)}));
});
test('independent tool executes in isolated SDK with matching anvil output',async()=>{
 const entry=await readFile(join(kit,'examples/anvil-order/main.js'),'utf8'),sdk=await readFile('src/plugins/guest.js','utf8'),calls=[],faults=[];
 const runtime=await createEngine(sdk,entry,[],m=>calls.push(m),e=>faults.push(e),2);
 function deliver(type,value){runtime.deliver({type,value});for(const m of calls.splice(0)){if(m.method==='render')last=m.value;runtime.deliver({type:'reply',key:m.key,value:null});}}
 let last;try{
 deliver('command',{id:'calculate',locale:'en-US'});deliver('action',{id:'item:sword'});deliver('action',{id:'level:sharpness',value:'5'});deliver('action',{id:'run'});
 assert.match(JSON.stringify(last),/Total levels 5/);assert.deepEqual(faults,[]);
 }finally{runtime.dispose();}
});
test('task identity, message attribution and content publication',()=>{
 const msgs=[];const r={id:'author',jobs:new Map(),sources:new Map(),grants:['content.provide','tasks.create','plugins.message'],pkg:{manifest:{extensions:[{id:'source',point:'content'}]}}};
 const peer={grants:['plugins.message'],win:{webContents:{send:(_k,v)=>msgs.push(v)}}};
 const runs=new Map([['author',r],['peer',peer]]);
 const id=extensionsCall(r,'tasks.start','Index',runs);extensionsCall(r,'tasks.update',{id,percent:33},runs);
 extensionsCall(r,'plugins.message',{target:'peer',body:'ready'},runs);assert.equal(msgs[0].value.from,'author');
 extensionsCall(r,'content.provide',{extension:'source',entries:[{projectId:'AANobbMI',title:'Sodium'}]},runs);
 assert.equal(extensionState([r]).sources.length,1);
 r.jobs.delete(id);assert.throws(()=>extensionsCall(r,'tasks.update',{id,percent:100},runs),/CANCELLED/);
 peer.grants=[];assert.throws(()=>extensionsCall(r,'plugins.message',{target:'peer',body:'x'},runs),/unavailable/);
});
