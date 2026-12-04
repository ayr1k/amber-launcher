import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,cp,rm,open,stat,readdir,truncate,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {PluginStore} from '../desktop/plugin-store.mjs';
import {bulkLimit,packBulk,readAsset} from '../desktop/plugin-kit/bulk.mjs';
import {createEngine} from '../src/plugins/engine.mjs';
import {capability,extensionsCall,extensionState,cancelExtensionTask} from '../desktop/plugin-extensions180.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {atomicJson} from '../desktop/core.mjs';
import {VanillaLauncher} from '../desktop/launcher.mjs';
import {Modrinth} from '../desktop/modrinth.mjs';
import {ModUpdates} from '../desktop/mod-updates.mjs';
import {Workflows} from '../desktop/workflows.mjs';
import {bundledCataloguePermission,lookupBundledCatalogue} from '../desktop/plugin-catalogue180.mjs';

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

async function runExample(pkg, handlers, extraGrants=pkg.manifest.permissions){
 const messages=[],faults=[];
 const run={id:pkg.manifest.id,pkg,grants:[...extraGrants],sources:new Map(),jobs:new Map()};
 const runs=new Map([[run.id,run]]);
 const bootstrap=await readFile('src/plugins/guest.js','utf8'),entry=Buffer.from(pkg.files[pkg.manifest.entry],'base64').toString('utf8');
 const runtime=await createEngine(bootstrap,entry,run.grants,m=>messages.push(m),e=>faults.push(e),2);
 run.win={webContents:{send:(_topic,event)=>runtime.deliver(event)}};
 async function pump(limit=100){
  for(let i=0;messages.length;i++){
   assert.ok(i<limit,'message loop did not settle');
   const msg=messages.shift();
   try{
    let result;
    if(msg.method==='asset.text')result=Buffer.from(pkg.files[msg.value],'base64').toString('utf8');
    else if(Object.hasOwn(handlers,msg.method))result=await handlers[msg.method](msg.value,run,runs);
    else{
     assert.ok(run.grants.includes(capability(msg.method)));
     result=await extensionsCall(run,msg.method,msg.value,runs);
    }
    runtime.deliver({type:'reply',key:msg.key,value:result});
   }catch(e){runtime.deliver({type:'reply',key:msg.key,error:e.message});}
  }
 }
 return {runtime,run,runs,pump,faults};
}

test('independent SDK catalogue installs the selected compatible version through host tasks and rejects revoked permission',async t=>{
 const root=await mkdtemp(join(tmpdir(),'amber-community-source-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const packagePath=join(root,'independent.amberplugin'),store=new PluginStore(join(root,'plugins'));
 await store.open();
 execFileSync(process.execPath,[join(kit,'package.mjs'),'pack',join(kit,'examples/independent-library'),packagePath]);
 const id=await store.installPath(packagePath,false,null),pkg=await store.load(store.registry[id].current);
 assert.equal(store.registry[id].enabled,false);
 assert.deepEqual(store.registry[id].grants,[]);
 for(const grants of [[],['content.provide']]){
  const denied=await runExample(pkg,{},grants);
  try{
   denied.runtime.deliver({type:'activate',value:null});await denied.pump();
   assert.deepEqual(extensionState(denied.runs).sources,[]);
   assert.throws(()=>extensionsCall(denied.run,'content.catalogue',{extension:'resources',projects:[]},denied.runs),/Invalid bundled catalogue/);
  }finally{denied.runtime.dispose();}
 }
 const guest=await runExample(pkg,{});
 t.after(()=>guest.runtime.dispose());
 guest.runtime.deliver({type:'activate',value:null});await guest.pump();
 assert.deepEqual(guest.faults,[]);
 assert.equal(extensionState(guest.runs).sources[0].entries[0].title,'Independent Library Stone');
 const publicRow=extensionState(guest.runs).sources[0].entries[0];
 assert.match(publicRow.id,/^plugin-/);
 assert.match(publicRow.description,/offline/);
 assert.ok(!JSON.stringify(extensionState(guest.runs)).includes('resource-1.txt'));
 const forged=JSON.parse(Buffer.from(pkg.files['catalog.json'],'base64').toString('utf8'));
 forged[0].versions[0].file.sha256='1'.repeat(64);
 assert.throws(()=>extensionsCall(guest.run,'content.catalogue',{extension:'resources',projects:forged},guest.runs),/integrity mismatch/);
 assert.equal(extensionState(guest.runs).sources[0].entries[0].id,publicRow.id);
 const declarations=JSON.parse(Buffer.from(pkg.files['catalog.json'],'base64').toString('utf8'));
 for(const asset of ['https://catalogue.example/resource.txt','file:///fixture/resource.txt',
   'http://192.168.1.50/resource.txt','../outside.txt']){
  const copy=structuredClone(declarations);copy[0].versions[0].file.asset=asset;
  assert.throws(()=>extensionsCall(guest.run,'content.catalogue',{extension:'resources',projects:copy},guest.runs),/Invalid bundled file declaration/);
 }
 const oversized=structuredClone(declarations);oversized[0].versions[0].file.size=512*1024+1;
 assert.throws(()=>extensionsCall(guest.run,'content.catalogue',{extension:'resources',projects:oversized},guest.runs),/Invalid bundled file declaration/);
 const peer={...guest.run,id:'other-example-publisher',sources:new Map()};
 guest.runs.set(peer.id,peer);
 extensionsCall(peer,'content.catalogue',{extension:'resources',projects:declarations},guest.runs);
 assert.notEqual(extensionState(guest.runs).sources[1].entries[0].id,publicRow.id);
 guest.runs.delete(peer.id);
 const core=new VanillaLauncher(join(root,'game'),{fetcher:()=>assert.fail('provider must never use network')});
 await core.init();
 const instance=randomUUID(),dir=join(core.root,'instances',instance);
 await mkdir(dir,{recursive:true});
 const profile={schema:1,id:instance,name:'Bundled catalogue test',game:'1.21.1',loader:'vanilla',status:'installed',
  createdAt:new Date().toISOString()};
 await atomicJson(join(dir,'instance.json'),profile);
 await atomicJson(join(dir,'version.json'),{id:'1.21.1',javaVersion:{majorVersion:21}});
 const content=new Modrinth(core);
 content.pluginCatalogue=(operation,key)=>lookupBundledCatalogue(guest.runs,operation,key);
 content.updates=new ModUpdates(core,content);
 const workflow=new Workflows(core,content);
 const versions=await content.versions(instance,publicRow.id);
 assert.equal(versions.length,2);
 assert.ok(versions.every(v=>v.project_id===publicRow.id));
 const selected=versions.find(v=>v.version_number==='1.2');
 await assert.rejects(content.versions(instance,selected.id),/Invalid bundled catalogue ID/);
 await assert.rejects(content.api('version/'+publicRow.id),/Invalid bundled catalogue ID/);
 await assert.rejects(content.api('project/'+publicRow.id+'/other'),/Invalid bundled catalogue route/);
 const plan=await content.preview(instance,selected.id,[],[],true);
 assert.deepEqual(plan.blockers,[]);
 const [file]=plan.files;
 assert.equal(file.algorithm,'sha256');
 await atomicJson(join(dir,'instance.json'),{...profile,game:'1.20.1'});
 await atomicJson(join(dir,'version.json'),{id:'1.20.1',javaVersion:{majorVersion:17}});
 assert.deepEqual(await content.versions(instance,publicRow.id),[]);
 await atomicJson(join(dir,'instance.json'),profile);
 await atomicJson(join(dir,'version.json'),{id:'1.21.1',javaVersion:{majorVersion:21}});
 const rechecked=await content.preview(instance,selected.id,[],[],true);
 const {asset}=declarations[0].versions[1].file;
 const originalBytes=pkg.files[asset];
 pkg.files[asset]=pkg.files[declarations[0].versions[0].file.asset];
 await assert.rejects(workflow.startContent(instance,rechecked),/Bundled file integrity mismatch/);
 assert.deepEqual(await content.list(instance),[]);
 const cache=join(core.root,'content-cache');
 assert.deepEqual(await readdir(cache).catch(e=>{if(e.code==='ENOENT')return [];throw e;}),[]);
 await workflow.dismissContent(instance);
 pkg.files[asset]=originalBytes;
 guest.run.grants=[];
 assert.equal(extensionState(guest.runs).sources.length,0);
 await assert.rejects(workflow.startContent(instance,rechecked),/permission was revoked/);
 await workflow.dismissContent(instance);
 assert.deepEqual(await content.list(instance),[]);
 guest.run.grants=[bundledCataloguePermission];
 const replace=content.updates.replace.bind(content.updates);
 content.updates.replace=async(...args)=>{
  guest.run.grants=[]; // The normal permission change arrives after staging, before commit.
  return replace(...args);
 };
 await assert.rejects(workflow.startContent(instance,await content.preview(instance,selected.id)),/permission was revoked/);
 assert.deepEqual(await content.list(instance),[]);
 await workflow.dismissContent(instance);
 guest.run.grants=[bundledCataloguePermission];
 content.updates.replace=async(...args)=>{
  const beforeCommit=args.pop();
  let stage=0;
  return replace(...args,()=>{
   if(++stage===2)guest.run.grants=[]; // Revoke after the copy, before the atomic manifest change.
   beforeCommit();
  });
 };
 await assert.rejects(workflow.startContent(instance,await content.preview(instance,selected.id)),/permission was revoked/);
 assert.deepEqual(await content.list(instance),[]);
 assert.deepEqual(await readdir(join(dir,'resourcepacks')),[]);
 await workflow.dismissContent(instance);
 content.updates.replace=replace;
 guest.run.grants=[bundledCataloguePermission];
 const done=await workflow.startContent(instance,await content.preview(instance,selected.id));
 assert.equal(done.state,'done');
 const bytes=await readFile(join(dir,'resourcepacks','independent-library-2.zip'));
 assert.equal(bytes.length,file.size);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),file.hash);
 assert.ok((await content.list(instance)).some(row=>row.managed&&row.enabled&&row.projectId===publicRow.id&&row.versionId===selected.id));
});

test('packaged atlas opens a verified chunk and exposes its real background index to task cancellation',async t=>{
 const root=await mkdtemp(join(tmpdir(),'amber-atlas-runtime-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const folder=join(root,'example'),bundle=join(root,'atlas.amberplugin'),store=new PluginStore(join(root,'plugins'));
 await store.open();
 await cp(join(kit,'examples/offline-atlas'),folder,{recursive:true});
 execFileSync(process.execPath,[join(kit,'generate-atlas.mjs'),folder]);
 execFileSync(process.execPath,[join(kit,'package.mjs'),'pack',folder,bundle]);
 const id=await store.installPath(bundle,false,null),item=store.registry[id].current,pkg=await store.load(item);
 const saved=join(store.root,item.digest+'.amberplugin'),seen=[],frames=[];
 let abortAtWait=true;
 const atlas=await runExample(pkg,{
  'render':value=>{frames.push(value);return null;},
  'assets.read':async value=>{seen.push(value);return readAsset(saved,item.header,value.offset,value.length);},
  'tasks.wait':async(value,run,runs)=>{
   if(abortAtWait){
    assert.equal(extensionState(runs).tasks[0].title,'Atlas section index');
    assert.equal(extensionState(runs).tasks[0].percent,3);
    cancelExtensionTask(run,value.id);
   }
   return extensionsCall(run,'tasks.wait',value,runs);
  }
 });
 t.after(()=>atlas.runtime.dispose());
 atlas.runtime.deliver({type:'command',value:{id:'atlas',locale:'en-US'}});await atlas.pump();
 assert.deepEqual(seen,[{offset:0,length:3072}]);
 assert.match(JSON.stringify(frames[0]),/Index atlas sections/);
 atlas.runtime.deliver({type:'action',value:{id:'index'}});await atlas.pump();
 assert.equal(extensionState(atlas.runs).tasks.length,0);
 assert.equal(seen.filter(range=>range.length===3).length,2);
 assert.deepEqual(atlas.faults,[]);
 abortAtWait=false;
 atlas.runtime.deliver({type:'action',value:{id:'index'}});await atlas.pump(180);
 assert.match(JSON.stringify(frames.at(-1)),/Indexed sections: 64/);
 assert.equal(extensionState(atlas.runs).tasks.length,0);
 assert.deepEqual(atlas.faults,[]);
 const fd=await open(bundle,'r+');
 await fd.write(Buffer.from([0]),0,1,(await fd.stat()).size-1);await fd.close();
 await assert.rejects(store.installPath(bundle,false,id),/checksum/);
 assert.deepEqual(store.registry[id].current,item);
 assert.deepEqual(await store.load(item),pkg);
 const updatedBundle=join(root,'atlas-update.amberplugin');
 await writeFile(join(folder,'manifest.json'),JSON.stringify({...pkg.manifest,version:'1.0.1'}));
 execFileSync(process.execPath,[join(kit,'package.mjs'),'pack',folder,updatedBundle]);
 await store.installPath(updatedBundle,false,id);
 assert.equal(store.registry[id].current.manifest.version,'1.0.1');
 assert.equal(store.registry[id].previous.digest,item.digest);
 await store.rollback(id);
 assert.equal(store.registry[id].current.digest,item.digest);
 assert.equal(store.registry[id].previous.manifest.version,'1.0.1');
 assert.deepEqual(await store.load(store.registry[id].current),pkg);
 await store.update(rows=>{delete rows[id]});await store.collect();
 assert.deepEqual(await readdir(store.root),['installed.json']);
});
