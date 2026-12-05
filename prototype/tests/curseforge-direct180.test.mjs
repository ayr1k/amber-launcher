// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import {VERSION} from '../desktop/product.mjs';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {mkdir, mkdtemp, readFile, readdir, realpath, rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {inspect} from 'node:util';
import {atomicJson} from '../desktop/core.mjs';
import {instanceState170} from '../desktop/content-state170.mjs';
import {officialFetch} from '../desktop/download.mjs';
import {PRODUCT_NAME, REPOSITORY_NAME} from '../desktop/edition.mjs';
import {VanillaLauncher} from '../desktop/launcher.mjs';
import {Modrinth} from '../desktop/modrinth.mjs';
import {ModUpdates} from '../desktop/mod-updates.mjs';
import {Workflows} from '../desktop/workflows.mjs';

const fixtureKey = 'fake-direct-transport-test-only';
const api = 'https://api.curseforge.com';
const edge = 'https://edge.forgecdn.net';
const handoff = 'https://mediafilez.forgecdn.net';
const path = '/files/100/456/direct-fixture.jar';
const payload = Buffer.from(createRequire(import.meta.url)('../desktop/vendor/fflate.cjs').zipSync({
  'fabric.mod.json': Buffer.from(JSON.stringify({schemaVersion:1,id:'direct_fixture',version:'1.0'}))
}));
const sha1 = bytes => createHash('sha1').update(bytes).digest('hex');
const project = {id:123, name:'Direct fixture', classId:6, allowModDistribution:true, isAvailable:true};
const file = {id:456, modId:123, isAvailable:true, fileName:'direct-fixture.jar', displayName:'Direct fixture',
  downloadUrl:edge + path, fileLength:payload.length, hashes:[{algo:1,value:sha1(payload)}],
  gameVersions:['1.21.1','Fabric'], releaseType:1, dependencies:[]};

function mockKey(t) {
  process.env.AMBER_CURSEFORGE_API_KEY = fixtureKey;
  t.after(() => delete process.env.AMBER_CURSEFORGE_API_KEY);
}

async function fixture(t, {changeProject, changeFile, edgeResponse, bytes = payload, handoffResponse} = {}) {
  const root = await realpath(await mkdtemp(join(tmpdir(),'amber-cf-direct-qa-')));
  t.after(() => rm(root,{recursive:true,force:true}));
  const requests = [];
  const send = async (input, options) => {
    const url = new URL(input), headers = new Headers(options.headers);
    requests.push({origin:url.origin, path:url.pathname});
    assert.ok([api,edge,handoff].includes(url.origin));
    assert.equal(options.redirect,'manual');
    assert.equal(options.credentials,'omit');
    assert.equal(options.cache,'no-store');
    assert.equal(options.referrerPolicy,'no-referrer');
    assert.ok(headers.get('user-agent').startsWith(REPOSITORY_NAME+'/'+VERSION));
    assert.equal(headers.get('x-api-key'),url.origin===handoff?null:fixtureKey);
    assert.equal(headers.get('cookie'),null);
    assert.equal(headers.get('authorization'),null);
    assert.equal(url.href.includes(fixtureKey),false);
    if (url.origin === api) {
      switch (url.pathname) {
        case '/v1/mods/search': return Response.json({data:[project],pagination:{totalCount:1}});
        case '/v1/mods/123': return Response.json({data:{...project,...changeProject?.()}});
        case '/v1/mods/123/files': return Response.json({data:[file],pagination:{totalCount:1}});
        case '/v1/mods/123/files/456': return Response.json({data:{...file,...changeFile?.()}});
        default: assert.fail('Unexpected metadata route');
      }
    }
    assert.equal(url.pathname,path);
    if (url.origin === edge) return edgeResponse?.() || new Response(null,{status:302,headers:{location:handoff+path}});
    return handoffResponse?.() || new Response(bytes);
  };
  const core = new VanillaLauncher(root,{fetcher:send});
  await core.init();
  const id = randomUUID(), dir = join(root,'instances',id);
  await mkdir(join(dir,'mods'),{recursive:true});
  await atomicJson(join(dir,'instance.json'),{schema:1,id,name:'Direct offline fixture',createdAt:new Date().toISOString(),
    game:'1.21.1',loader:'fabric',status:'installed'});
  await atomicJson(join(dir,'version.json'),{id:'1.21.1',javaVersion:{majorVersion:21}});
  const content = new Modrinth(core);
  content.updates = new ModUpdates(core,content);
  return {root,id,dir,core,content,requests,workflow:new Workflows(core,content),
    preview:() => content.preview(id,'cf-123-456',[],[],true,'curseforge')};
}

test(PRODUCT_NAME+' direct fixture searches, selects the exact version, and commits a verified install',async t => {
  mockKey(t);
  const f = await fixture(t);
  const search = await f.content.search(f.id,{query:'Direct fixture',provider:'curseforge'});
  assert.equal(search.hits[0].id,'cf-123');
  assert.equal((await f.content.versions(f.id,'cf-123','curseforge'))[0].id,'cf-123-456');
  const plan = await f.preview();
  assert.equal(plan.compatible,true);
  const before = f.requests.length;
  assert.equal((await f.workflow.startContent(f.id,plan)).state,'done');
  assert.deepEqual(f.requests.slice(before),[
    {origin:api,path:'/v1/mods/123'},
    {origin:api,path:'/v1/mods/123/files/456'},
    {origin:edge,path},
    {origin:handoff,path}
  ]);
  const saved = await readFile(join(f.dir,'mods',file.fileName));
  assert.equal(saved.length,file.fileLength);
  assert.equal(sha1(saved),file.hashes[0].value);
  const installed = (await f.content.list(f.id)).find(entry => entry.versionId === 'cf-123-456');
  assert.ok(installed?.managed && installed.enabled && !installed.missing);
  const receipt = await readFile(join(f.dir,'content.json'),'utf8');
  assert.equal(receipt.includes(fixtureKey),false);
});

test(PRODUCT_NAME+' direct fixture refuses unknown/revoked authorization, redirects, bad bytes, and unsafe diagnostics',async t => {
  mockKey(t);
  const cases = [
    ['unknown author permission', {changeProject:()=>({allowModDistribution:undefined})}, []],
    ['author withdraws distribution', {changeProject:()=>({allowModDistribution:false})}, []],
    ['unknown exact file availability', {changeFile:()=>({isAvailable:undefined})}, []],
    ['CDN handoff is not a primary file address', {changeFile:()=>({downloadUrl:handoff+path})}, []],
    ['file ID mismatches', {changeFile:()=>({id:457})}, []],
    ['declared hash changes', {changeFile:()=>({hashes:[{algo:1,value:'0'.repeat(40)}]})}, []],
    ['declared size changes', {changeFile:()=>({fileLength:payload.length+1})}, []],
    ['Edge declines access', {edgeResponse:()=>new Response(fixtureKey,{status:401})}, [edge]],
    ['Edge forbids access', {edgeResponse:()=>new Response(fixtureKey,{status:403})}, [edge]],
    ['unapproved handoff', {edgeResponse:()=>new Response(null,{status:302,headers:{location:'https://invalid.example'+path+'?ticket='+fixtureKey}})}, [edge]],
    ['same host changes the file path', {edgeResponse:()=>new Response(null,{status:302,headers:{location:edge+'/files/100/457/other.jar'}})}, [edge]],
    ['second handoff', {handoffResponse:()=>new Response(null,{status:302,headers:{location:edge+path}})}, [edge,handoff]],
    ['wrong byte length', {bytes:payload.subarray(0,-1)}, [edge,handoff]],
    ['wrong byte digest', {bytes:Buffer.alloc(payload.length)}, [edge,handoff]],
  ];
  for (const [label, settings, cdn] of cases) await t.test(label,async subtest => {
    let installing = false;
    const {changeProject,changeFile,...transfer} = settings;
    const f = await fixture(subtest,{...transfer,
      changeProject:() => installing ? changeProject?.() : undefined,
      changeFile:() => installing ? changeFile?.() : undefined});
    const plan = await f.preview();
    assert.equal(plan.compatible,true);
    installing = true;
    await assert.rejects(f.workflow.startContent(f.id,plan),error => {
      assert.equal(inspect(error,{depth:8}).includes(fixtureKey),false);
      return true;
    });
    if (label === 'declared hash changes') await assert.rejects(f.workflow.retry(f.id),/approved CurseForge files changed/);
    const report = await readFile(join(await instanceState170(f.core,f.id),'content-task.json'),'utf8');
    assert.equal(report.includes(fixtureKey),false);
    assert.deepEqual(f.requests.filter(row=>row.origin!==api).map(row=>row.origin),cdn);
    assert.deepEqual(await readdir(join(f.dir,'mods')),[]);
    const cache = await readdir(join(f.root,'content-cache')).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return [];
    });
    assert.deepEqual(cache,[]);
  });
  const known = api+'/v1/mods/123';
  await assert.rejects(officialFetch(known,{fetcher:async()=>{throw Error('fixture transport dump: '+fixtureKey);}}),error => {
    assert.equal(error.code,'CURSEFORGE_DIRECT_REQUEST');
    assert.equal(inspect(error,{depth:8}).includes(fixtureKey),false);
    return true;
  });
});
