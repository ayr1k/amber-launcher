// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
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

test('unregistered, stale, redirected and disconnected catalogue fail closed with official search handoff',async()=>{
  let engine=new CurseForgeMcim180({fetcher:()=>assert.fail('unregistered source made a request')});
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
