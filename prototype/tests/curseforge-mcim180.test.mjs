// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import {VERSION} from '../desktop/product.mjs';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readFile,realpath,rm,writeFile,lstat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,sep} from 'node:path';
import {createRequire} from 'node:module';
import {atomicJson} from '../desktop/core.mjs';
import {CurseForgeMcim180,curseForgeOfficialPage180,mcimProvider180} from '../desktop/curseforge-mcim180.mjs';
import {PRODUCT_NAME} from '../desktop/edition.mjs';
import {VanillaLauncher} from '../desktop/launcher.mjs';
import {Modrinth} from '../desktop/modrinth.mjs';
import {ModUpdates} from '../desktop/mod-updates.mjs';
import {ModImport} from '../desktop/mod-import.mjs';
import {Workflows} from '../desktop/workflows.mjs';

const now=Date.parse('2026-12-03T00:00:00Z');
const namespace='https://mod.mcimirror.top';
const archiveName='offline-catalogue-fixture.jar';
const project={id:456789,name:'Offline catalogue fixture',slug:'offline-catalogue-fixture',classId:6,
  isAvailable:true,allowModDistribution:true};
const file={modId:project.id,id:987654,fileName:archiveName,displayName:'Offline 2.0',releaseType:1,
  fileLength:321,hashes:[{algo:1,value:'a'.repeat(40)}],gameVersions:['1.21.1','Fabric'],
  downloadUrl:'https://edge.forgecdn.net/files/987/654/'+archiveName,isAvailable:true,
  dependencies:[{modId:567890,relationType:3}]};
const metadata=async()=>({item:{game:'1.21.1',loader:'fabric'}});

function catalogue() {
  const requests=[];
  const core={metadata,fetcher:async(input,options)=>{
    const url=new URL(input);
    assert.equal(url.origin,namespace);
    assert.equal(options.redirect,'manual');
    assert.equal(options.credentials,'omit');
    if(url.pathname.endsWith('/search'))assert.equal(url.searchParams.get('pageSize'),'50');
    const headers=new Headers(options.headers);
    assert.ok(!headers.has('x-api-key')&&!headers.has('authorization')&&!headers.has('cookie'));
    assert.ok(headers.get('user-agent').startsWith(PRODUCT_NAME+'/'));
    requests.push(url.pathname);
    const data=url.pathname.endsWith('/search')?[project]:url.pathname.endsWith('/files')?[file,{...file,id:987655,gameVersions:['1.20.1','Forge']}]:project;
    return Response.json({data,pagination:{totalCount:1}}, {headers:{checked_at:'2026-12-03T00:00:00Z'}});
  }};
  return {requests,content:new Modrinth(core,undefined,new CurseForgeMcim180(core,{registered:[PRODUCT_NAME],now:()=>now}))};
}

test(PRODUCT_NAME+' fixture: explicit MCIM search, compatibility, dependency metadata and official file handoff',async()=>{
  const {content,requests}=catalogue();
  const result=await content.search('test',{provider:mcimProvider180,query:'Offline catalogue fixture'});
  assert.deepEqual(result.hits.map(h=>h.id),['cf-456789']);
  assert.equal(result.source.host,'mod.mcimirror.top');
  const versions=await content.versions('test',result.hits[0].id,mcimProvider180);
  assert.deepEqual(versions.map(v=>v.id),['cf-456789-987654']);
  assert.equal(versions[0].files[0].url,null,'cached metadata must not become a download route');
  assert.deepEqual(versions[0].dependencies,[{project_id:'cf-567890',dependency_type:'required'}]);
  assert.equal(curseForgeOfficialPage180({projectId:result.hits[0].id,slug:result.hits[0].slug,
    type:result.hits[0].type,versionId:versions[0].id}),
  'https://www.curseforge.com/minecraft/mc-mods/offline-catalogue-fixture/files/987654');
  assert.equal(requests.length,3);
});

test(PRODUCT_NAME+' registered catalogue sends the edition identity',async()=>{
  const engine=new CurseForgeMcim180({fetcher:async(input,{headers})=>{
    assert.equal(new URL(input).origin,namespace);
    assert.equal(new Headers(headers).get('user-agent'),PRODUCT_NAME+'/'+VERSION);
    return Response.json({data:project},{headers:{checked_at:'2026-12-03T00:00:00Z'}});
  }},{now:()=>now});
  assert.deepEqual(await engine.json('curseforge','mods/456789'),{data:project});
});

test('untimestamped search can be browsed, but HTTP Date cannot authorize a mod or file',async()=>{
  let source;
  const engine=new CurseForgeMcim180({fetcher:async input=>{
    const path=new URL(input).pathname;
    const data=path.endsWith('/search')?[{...project,downloadUrl:file.downloadUrl}]:path.endsWith('/987654')?file:project;
    return Response.json({data},{headers:{date:new Date(now).toUTCString()}});
  }},{now:()=>now});
  const hits=await engine.json('curseforge','mods/search?gameId=432',{status:value=>{source=value;}});
  assert.equal(hits.data[0].id,project.id);
  assert.equal(hits.data[0].downloadUrl,undefined);
  assert.equal(source.browseOnly,true);
  await assert.rejects(engine.json('curseforge','mods/456789'),/freshness/);
  await assert.rejects(engine.json('curseforge','mods/456789/files/987654',{exactFile:true}),/freshness/);
});

test('unregistered, stale, redirected and disconnected catalogue fail closed with official search handoff',async()=>{
  let engine=new CurseForgeMcim180({fetcher:()=>assert.fail('unregistered source made a request')},{registered:[]});
  await assert.rejects(engine.json('curseforge','mods/456789'),{code:'CURSEFORGE_MCIM_NOT_REGISTERED'});
  const opts={registered:[PRODUCT_NAME],now:()=>now};
  let count=0;
  engine=new CurseForgeMcim180({fetcher:async()=>{count++;return new Response(null,{status:302,
    headers:{location:'https://amber.ayuki-ayr1k.com/'}});}},opts);
  await assert.rejects(engine.json('curseforge','mods/456789'),/HTTP 302/);
  assert.equal(count,1);
  engine=new CurseForgeMcim180({fetcher:async()=>Response.json({data:[{...file,modId:567890}]},
    {headers:{checked_at:'2026-12-03T00:00:00Z'}})},opts);
  await assert.rejects(engine.json('curseforge','mods/456789/files?pageSize=50'),/different project/);
  engine=new CurseForgeMcim180({fetcher:async()=>Response.json({data:project},
    {headers:{sync_at:'2026-12-02T00:00:00Z'}})},opts);
  await assert.rejects(engine.json('curseforge','mods/456789'),/freshness/);
  engine=new CurseForgeMcim180({fetcher:async()=>{throw Error('fixture network unavailable');}},opts);
  await assert.rejects(engine.json('curseforge','mods/456789'),/catalogue is unavailable/);
  await assert.rejects(engine.json('curseforge','../files/456789'),/Unsupported/);
  const page=new URL(curseForgeOfficialPage180({query:'Example & #'}));
  assert.equal(page.origin,'https://www.curseforge.com');
  assert.equal(page.searchParams.get('search'),'Example & #');
  assert.throws(()=>curseForgeOfficialPage180({projectId:'cf-456789',slug:'example',type:'mod',
    versionId:'cf-1-987654'}),/does not belong/);
});

test(PRODUCT_NAME+' fixture: local import commits exact bytes to an isolated instance',async t=>{
  const parent=await realpath(tmpdir());
  const root=await mkdtemp(join(parent,'amber-mcim-import-'));
  t.after(async()=>{assert.ok(root.startsWith(parent+sep));await rm(root,{recursive:true,force:true});});
  const core=new VanillaLauncher(root,{fetcher:async()=>assert.fail('local import must not require network')});
  await core.init();
  const id=randomUUID(),dir=join(root,'instances',id);
  await mkdir(join(dir,'mods'),{recursive:true});
  await atomicJson(join(dir,'instance.json'),{schema:1,id,name:'MCIM isolated fixture',
    createdAt:new Date().toISOString(),game:'1.21.1',loader:'fabric',status:'installed'});
  await atomicJson(join(dir,'version.json'),{id:'1.21.1',javaVersion:{majorVersion:21}});
  const {zipSync}=createRequire(import.meta.url)('../desktop/vendor/fflate.cjs');
  const jar=Buffer.from(zipSync({'fabric.mod.json':Buffer.from(JSON.stringify({id:'offline_fixture',
    name:'Isolated import fixture',version:'2.0',depends:{minecraft:'1.21.1'}}))}));
  const source=join(root,archiveName);
  await writeFile(source,jar);
  const content=new Modrinth(core), importer=new ModImport(core,content,new ModUpdates(core,content));
  const plan=await importer.preview(id,[source],false);
  assert.deepEqual(plan.rows[0].blockers,[]);
  const sha1=buffer=>createHash('sha1').update(buffer).digest('hex');
  assert.equal(plan.rows[0].hash,sha1(jar));
  assert.equal(plan.rows[0].size,jar.length);
  const job=await importer.apply(id,plan.id,[plan.rows[0].key],true);
  for(let i=0;i<1000&&core.jobs.find(j=>j.id===job.id)?.state==='running';i++){
    await new Promise(resolve=>setTimeout(resolve,5));
  }
  assert.equal(core.jobs.find(j=>j.id===job.id)?.state,'done');
  assert.deepEqual(await readFile(join(dir,'mods',archiveName)),jar);
  const installed=await content.list(id);
  assert.ok(installed.some(row=>row.relative==='mods/'+archiveName&&row.enabled&&row.managed&&!row.missing));
  assert.equal((await lstat(join(dir,'mods',archiveName))).size,jar.length);
  assert.deepEqual(await readFile(source),jar);
});

async function automaticFixture(t) {
  const parent=await realpath(tmpdir());
  const root=await mkdtemp(join(parent,'amber-mcim-cdn-'));
  t.after(async()=>{assert.ok(root.startsWith(parent+sep));await rm(root,{recursive:true,force:true});});
  const top={...project},dep={...project,id:567890,name:'Required fixture',slug:'required-fixture'};
  const payloads=new Map();
  const {zipSync}=createRequire(import.meta.url)('../desktop/vendor/fflate.cjs');
  const makeFile=(id,modId,fileName,dependencies)=>{
    const bytes=Buffer.from(zipSync({'fabric.mod.json':Buffer.from(JSON.stringify({
      id:'fixture_'+modId,name:fileName,version:'1.0',depends:{minecraft:'1.21.1'}
    }))}));
    payloads.set(fileName,bytes);
    return {...file,id,modId,fileName,fileLength:bytes.length,dependencies,
      downloadUrl:'https://edge.forgecdn.net/files/100/'+id+'/'+fileName,
      hashes:[{algo:1,value:createHash('sha1').update(bytes).digest('hex')}]};
  };
  const selected=makeFile(file.id,top.id,archiveName,file.dependencies);
  const required=makeFile(987656,dep.id,'required-fixture.jar',[]);
  const catalogue=new Map([[top.id,top],[dep.id,dep]]);
  const exact=new Map([[selected.id,selected],[required.id,required]]);
  const requests=[],behavior={};
  const core=new VanillaLauncher(root,{fetcher:async(input,options)=>{
    const url=new URL(input),headers=new Headers(options.headers);
    assert.equal(options.redirect,'manual');
    assert.equal(options.credentials,'omit');
    assert.equal(headers.get('user-agent'),PRODUCT_NAME+'/'+VERSION);
    assert.ok(!headers.has('x-api-key')&&!headers.has('authorization')&&!headers.has('cookie'));
    requests.push(url);
    if(url.origin===namespace){
      const [,projectId,matchFile]=url.pathname.match(/\/mods\/(\d+)(?:\/files(?:\/(\d+))?)?$/)||[];
      const data=matchFile?exact.get(+matchFile):url.pathname.endsWith('/files')?
        [...exact.values()].filter(row=>row.modId===+projectId):catalogue.get(+projectId);
      assert.ok(data);
      return Response.json({data,pagination:{totalCount:1}}, {headers:{checked_at:new Date(now).toISOString()}});
    }
    assert.ok(['edge.forgecdn.net','mediafilez.forgecdn.net'].includes(url.hostname));
    const name=url.pathname.split('/').at(-1);
    assert.ok(payloads.has(name));
    if(behavior.denied) return new Response(null,{status:behavior.denied});
    if(url.hostname==='edge.forgecdn.net')return new Response(null,{status:302,
      headers:{location:behavior.redirect||'https://mediafilez.forgecdn.net'+url.pathname}});
    const bytes=payloads.get(name);
    if(behavior.badBytes===name)return new Response(Buffer.alloc(bytes.length,0x61),{status:200});
    return new Response(bytes,{status:200});
  }});
  await core.init();
  const id=randomUUID(),dir=join(root,'instances',id);
  await mkdir(join(dir,'mods'),{recursive:true});
  await atomicJson(join(dir,'instance.json'),{schema:1,id,name:'Offline MCIM install',createdAt:new Date().toISOString(),
    game:'1.21.1',loader:'fabric',status:'installed'});
  await atomicJson(join(dir,'version.json'),{id:'1.21.1',javaVersion:{majorVersion:21}});
  const content=new Modrinth(core,undefined,new CurseForgeMcim180(core,{registered:[PRODUCT_NAME],now:()=>now}));
  content.updates=new ModUpdates(core,content);
  const workflow=new Workflows(core,content);
  const preview=(excluded=[])=>content.preview(id,'cf-456789-987654',[],excluded,true,mcimProvider180);
  const cdnRequests=()=>requests.filter(url=>url.origin!==namespace);
  return {id,dir,selected,required,top,dep,behavior,preview,requests,cdnRequests,payloads,content,workflow};
}

test(PRODUCT_NAME+' fixture: workflow installs exact CDN bytes and required dependency as one transaction',async t=>{
  const f=await automaticFixture(t),plan=await f.preview();
  assert.deepEqual(plan.blockers,[]);
  assert.equal(plan.required.length,1);
  assert.deepEqual(plan.files.map(row=>row.versionId),['cf-456789-987654','cf-567890-987656']);
  assert.equal(f.cdnRequests().length,0);
  const done=await f.workflow.startContent(f.id,plan);
  assert.equal(done.state,'done');
  assert.equal(f.cdnRequests().length,4);
  for(const item of [f.selected,f.required]){
    const landed=await readFile(join(f.dir,'mods',item.fileName));
    assert.deepEqual(landed,f.payloads.get(item.fileName));
    assert.equal(landed.length,item.fileLength);
    assert.equal(createHash('sha1').update(landed).digest('hex'),item.hashes[0].value);
  }
  assert.equal((await f.content.list(f.id)).filter(row=>row.managed&&row.enabled&&!row.missing).length,2);
  const requestCount=f.requests.length;
  const updates=await f.content.updates.scan(f.id);
  assert.equal(updates.rows.filter(row=>row.error?.includes('CurseForge')).length,2);
  assert.equal(f.requests.length,requestCount);
});

test('MCIM refuses skipped or unapproved dependencies and rechecks permission before file requests',async t=>{
  const f=await automaticFixture(t);
  assert.match((await f.preview(['cf-456789-987654:0'])).blockers.join(' '),/every author-declared/);
  f.dep.allowModDistribution=undefined;
  assert.match((await f.preview()).blockers.join(' '),/Third-party download unavailable/);
  f.dep.allowModDistribution=true;
  const plan=await f.preview();
  f.top.allowModDistribution=false;
  await assert.rejects(f.workflow.startContent(f.id,plan),/authorization.*changed/i);
  assert.ok(!f.cdnRequests().some(url=>url.pathname.endsWith(archiveName)));
  assert.deepEqual(await f.content.list(f.id),[]);
});

test('MCIM rejects invented CDN paths, denied requests, and invalid bytes without touching the instance',async t=>{
  const f=await automaticFixture(t);
  f.selected.downloadUrl='https://edge.forgecdn.net.evil.example/files/123/456/'+archiveName;
  assert.ok((await f.preview()).blockers.length);
  f.selected.downloadUrl='https://edge.forgecdn.net/files/100/987654/'+archiveName;
  for(const denied of [401,403]){
    f.behavior.denied=denied;
    const plan=await f.preview(),old=f.cdnRequests().length;
    await assert.rejects(f.workflow.startContent(f.id,plan),/Open the official file page/);
    assert.ok(f.cdnRequests().slice(old).every(url=>url.hostname==='edge.forgecdn.net'));
    await f.workflow.dismissContent(f.id);
  }
  delete f.behavior.denied;
  f.behavior.redirect='https://mediafilez.forgecdn.net/files/000/001/'+archiveName;
  const plan=await f.preview(),before=f.cdnRequests().length;
  await assert.rejects(f.workflow.startContent(f.id,plan),/Open the official file page/);
  assert.ok(f.cdnRequests().slice(before).every(url=>url.hostname==='edge.forgecdn.net'));
  await f.workflow.dismissContent(f.id);
  delete f.behavior.redirect;
  f.behavior.badBytes=f.selected.fileName;
  await assert.rejects(f.workflow.startContent(f.id,await f.preview()),/Open the official file page/);
  assert.deepEqual(await f.content.list(f.id),[]);
  const attempts=f.cdnRequests().length;
  f.selected.hashes=[{algo:1,value:'b'.repeat(40)}];
  await assert.rejects(f.workflow.retry(f.id),/approved CurseForge files changed/);
  assert.equal(f.cdnRequests().length,attempts);
});
