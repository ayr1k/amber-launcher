// SPDX-License-Identifier: MPL-2.0
import {grantLaunch} from '../desktop/launch-authorization.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import { mkdtemp, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { download, downloadPool, safeURL, safePath, verified, verifyLaunchFiles } from '../desktop/download.mjs';
import { rulesAllow, requiredJava, planFiles, assetFiles, extractZip, offlineUUID, launchArguments } from '../desktop/vanilla.mjs';
import { gameEnvironment } from '../desktop/platform135.mjs';
import { VanillaLauncher } from '../desktop/launcher.mjs';
import { MANIFEST_URL } from '../desktop/core.mjs';
const {zipSync}=createRequire(import.meta.url)('../desktop/vendor/fflate.cjs');
async function temporary(t){const base=resolve(tmpdir()),root=await mkdtemp(join(base,'amber-vanilla-'));t.after(()=>{if(!root.startsWith(base+sep))throw Error('unsafe cleanup');return rm(root,{recursive:true,force:true});});return root;}
const hash=bytes=>createHash('sha1').update(bytes).digest('hex');
const url='https://libraries.minecraft.net/test.jar';

test('Windows rules use ordered actions and gate optional features',()=>{
 const windows = gameEnvironment('win32','x64');
 assert.equal(rulesAllow([{action:'allow',os:{name:'osx'}}],windows),false);
 assert.equal(rulesAllow([{action:'allow'},{action:'disallow',os:{name:'windows'}}],windows),false);
 assert.equal(rulesAllow([{action:'allow',features:{is_demo_user:true}}],windows),false);
 assert.equal(rulesAllow([{action:'allow',os:{name:'windows',arch:'x86_64'}}],windows),true);
});
test('path and URL restrictions reject traversal, ADS, device names and untrusted redirects',()=>{
 for(const p of ['../evil','foo/../../evil','C:/evil','foo:ads','con.txt','/absolute','folder\\evil','folder./file'])assert.throws(()=>safePath('C:/data',p));
 for(const u of ['http://libraries.minecraft.net/a','https://example.com/a','https://user@libraries.minecraft.net/a'])assert.throws(()=>safeURL(u));
});
test('downloader verifies cached files and repairs corruption using atomic replacement',async t=>{
 const root=await temporary(t),bytes=Buffer.from('verified data'),file={path:join(root,'test.jar'),url,hash:hash(bytes),size:bytes.length};let calls=0;
 const options={root,fetcher:async()=>{calls++;return new Response(bytes);}};
 await download(file,options);assert.equal(await verified(file),true);
 await download(file,options);assert.equal(calls,1);
 await writeFile(file.path,'bad');await download(file,options);assert.equal(calls,2);assert.equal(await readFile(file.path,'utf8'),'verified data');
});
test('invalid downloads retry without publishing partial or corrupt files',async t=>{
 const root=await temporary(t);let calls=0;
 await assert.rejects(download({path:join(root,'bad.jar'),url,hash:hash('good'),size:4},{root,fetcher:async()=>{calls++;return new Response('oops');}}),/校验/);
 assert.equal(calls,3);assert.deepEqual(await readdir(root),[]);
});
test('cancelled downloads cannot be reported as complete',async t=>{
 const root=await temporary(t),controller=new AbortController();controller.abort();
 await assert.rejects(download({path:join(root,'a'),url,hash:hash('a')},{root,signal:controller.signal}));assert.deepEqual(await readdir(root),[]);
});
test('pool honors concurrency and completes every distinct file once',async t=>{
 const root=await temporary(t);let active=0,max=0,completed=0;
 const files=Array.from({length:9},(_,n)=>({path:join(root,n+'.jar'),url,hash:hash('x'),size:1}));
 await downloadPool([...files,files[0]],{root,threads:3,onFile:()=>completed++,fetcher:async()=>{active++;max=Math.max(active,max);await new Promise(r=>setTimeout(r,15));active--;return new Response('x');}});
 assert.equal(max,3);assert.equal(completed,9);
});
test('launch checks bound concurrency and report the first broken file in manifest order', async () => {
 await assert.rejects(verifyLaunchFiles({length: 0}, assert.fail), /Invalid launch file list/);
 const files = Array.from({length: 30}, (_, index) => index);
 const firstBatch = Promise.withResolvers();
 const resume = Promise.withResolvers();
 const earlier = Error('Earlier file failed');
 const later = Error('Later file failed');
 const started = [];
 let ended = 0;
 const checks = verifyLaunchFiles(files, async index => {
  started.push(index);
  if (started.length === 8) firstBatch.resolve();
  try {
   if (index === 1) throw later;
   await resume.promise;
   if (index === 0) throw earlier;
  } finally {
   ended++;
  }
 });
 const failure = assert.rejects(checks, error => error === earlier);
 await firstBatch.promise;
 assert.deepEqual(started, files.slice(0, 8));
 resume.resolve();
 await failure;
 assert.equal(ended, 8);
 assert.equal(started.length, 8);
});
test('cancelling launch checks stops scheduling and waits for active checks to settle', async () => {
 const controller = new AbortController();
 const resume = Promise.withResolvers();
 const files = Array.from({length: 25}, (_, index) => index);
 let started = 0;
 let ended = 0;
 const checks = verifyLaunchFiles(files, async (_file, signal) => {
  assert.equal(signal, controller.signal);
  started++;
  await resume.promise;
  ended++;
 }, controller.signal);
 const cancelled = assert.rejects(checks, error => error === controller.signal.reason);
 controller.abort(Error('Launch cancelled'));
 resume.resolve();
 await cancelled;
 assert.equal(started, 8);
 assert.equal(ended, 8);
});
test('ZIP extraction rejects traversal before writing outside the destination',async t=>{
 const root=await temporary(t),archive=join(root,'bad.zip');await writeFile(archive,zipSync({'../outside.dll':new Uint8Array([1])}));
 await assert.rejects(extractZip(archive,join(root,'out')),/不安全/);
});
test('legacy native extraction honors exclusions',async t=>{
 const root=await temporary(t),archive=join(root,'native.zip');await writeFile(archive,zipSync({'native.dll':new Uint8Array([1]),'META-INF/x.dll':new Uint8Array([2]),'README':new Uint8Array([3])}));
 await extractZip(archive,join(root,'out'),{exclude:['META-INF/'],onlyNative:true});assert.deepEqual(await readdir(join(root,'out')),['native.dll']);
});
test('launch arguments keep spaced paths as a single argument and omit unsupported optional features',()=>{
 const meta={id:'1.21.1',javaVersion:{majorVersion:21},assetIndex:{id:'17'},mainClass:'net.minecraft.client.main.Main',arguments:{jvm:['-cp','${classpath}'],game:['--username','${auth_player_name}','--gameDir','${game_directory}',{rules:[{action:'allow',features:{is_demo_user:true}}],value:'--demo'}]}};
 const args=launchArguments(meta,{classpath:['C:/with space/a.jar'],logging:null},{dir:'C:/with space/instance',root:'C:/root',natives:'C:/native',username:'Player',memory:3});
 assert.ok(args.includes('C:/with space/instance'));assert.ok(args.includes('C:/with space/a.jar'));assert.ok(!args.includes('--demo'));assert.ok(args.includes('-Xmx3G'));assert.equal(requiredJava(meta),21);
 assert.throws(()=>launchArguments(meta,{classpath:[]},{username:'bad;name'}),/名称/);
 assert.equal(offlineUUID('Notch'),'b50ad385829d3141a2167e7d7539ba7f');
});
test('resource planning requires trusted hashes and legacy Java is inferred conservatively',()=>{
 assert.throws(()=>assetFiles({objects:{a:{hash:'bad',size:1}}},'C:/root'));
 assert.throws(()=>planFiles({inheritsFrom:'1.21'},'C:/root'));
 assert.equal(requiredJava({id:'1.12.2'}),8);assert.equal(requiredJava({id:'1.17.1'}),16);
});

test('installer commits complete receipts, rejects corrupt launch files, and protects running instances',async t=>{
 const root=await temporary(t),client='client fixture',asset='asset fixture';
 const index=JSON.stringify({objects:{'sound/test':{hash:hash(asset),size:asset.length}}});
 const meta=JSON.stringify({id:'1.21.1',mainClass:'example.Main',javaVersion:{majorVersion:21},libraries:[],downloads:{client:{url,sha1:hash(client),size:client.length}},assetIndex:{id:'test',url:'https://piston-meta.mojang.com/test-index',sha1:hash(index),size:index.length},arguments:{jvm:[],game:[]}});
 const manifest=JSON.stringify({latest:{release:'1.21.1'},versions:[{id:'1.21.1',type:'release',url:'https://piston-meta.mojang.com/test-meta',sha1:hash(meta)}]});
 const fetcher=async path=>new Response(path===MANIFEST_URL?manifest:path.endsWith('test-meta')?meta:path.endsWith('test-index')?index:path===url?client:asset);
 const core=new VanillaLauncher(root,{fetcher});await core.versions();const instance=await core.createInstance({name:'Fixture',game:'1.21.1'});
 const job=await core.install(instance.id,{threads:2});
 for(let n=0;n<200&&core.status().jobs[0].state==='running';n++)await new Promise(r=>setTimeout(r,10));
 assert.equal(core.status().jobs[0].state,'done',core.status().jobs[0].error);
 assert.equal((await core.listInstances())[0].status,'installed');
 const dir=await core.instancePath(instance.id),receipt=JSON.parse(await readFile(join(dir,'installation.json'),'utf8'));assert.equal(receipt.files.length,3);
 const damaged=safePath(root,receipt.files[0].relative),identity=grantLaunch({name:'Fixture',uuid:'1'.repeat(32),accessToken:'0'},()=>{});
 await writeFile(damaged,Buffer.alloc(receipt.files[0].size,1));
 await assert.rejects(core.launch(instance.id,{identity}),/缺失或损坏/);
 await rm(damaged);
 await assert.rejects(core.launch(instance.id,{identity}),/缺失或损坏/);
 await writeFile(join(dir,'.amber-session.json'),JSON.stringify({pid:process.pid,game:true}));await assert.rejects(core.install(instance.id),/运行中/);
});

test('instance metadata replacement cannot turn a successful game launch into an error', async t => {
 for (const persistent of [false, true]) {
  await t.test(persistent ? 'persistent denial' : 'temporary Windows denial', async t => {
   const dir = await temporary(t);
   const core = new VanillaLauncher(dir);
   const instance = {id: 'fixture', name: 'Before launch', status: 'installed'};
   const meta = {id: '1.21.1', mainClass: 'example.Main', assetIndex: {id: 'test'}, arguments: {jvm: [], game: []}};
   core.runtimeMetadata = async () => ({dir, item: {...instance}, meta, plan: {natives: [], classpath: []}});
   core.resolveGameJava = async () => ({path: process.execPath, version: 'fixture'});
   const file = join(dir, 'instance.json');
   const metadata = JSON.stringify(meta);
   await writeFile(file, JSON.stringify(instance));
   await writeFile(join(dir, 'version.json'), metadata);
   await writeFile(join(dir, 'installation.json'), JSON.stringify({metadataSha1: hash(metadata), files: []}));

   const {spawn} = childProcess;
   const {rename} = fs;
   const updated = {...instance, name: 'Changed during launch'};
   let child, closed, attempts = 0;
   t.mock.method(childProcess, 'spawn', (executable, _args, options) => {
    child = spawn(executable, ['-e', 'setInterval(() => {}, 1000)'], {...options, windowsHide: true});
    closed = once(child, 'close');
    return child;
   });
   t.mock.method(fs, 'rename', async (source, destination) => {
    if (destination === file) {
     attempts++;
     if (attempts === 1) await writeFile(file, JSON.stringify(updated));
     if (persistent || attempts === 1) {
      throw Object.assign(Error('synthetic rename denial'), {code: 'EPERM', syscall: 'rename'});
     }
    }
    return rename(source, destination);
   });
   const warning = t.mock.method(console, 'warn', () => {});
   syncBuiltinESMExports();
   try {
    const run = await core.launch(instance.id, {identity: grantLaunch({name: 'Fixture', uuid: '1'.repeat(32), accessToken: '0'}, () => {})});
    const session = core.status().processes[0];
    const saved = JSON.parse(await readFile(file, 'utf8'));
    const retries = process.platform === 'win32';
    const recovered = retries && !persistent;
    assert.equal(run.pid, child.pid);
    assert.equal(session.state, 'running');
    assert.equal(attempts, retries ? (persistent ? 5 : 2) : 1);
    assert.deepEqual(saved, recovered ? {...updated, lastPlayed: session.startedAt} : updated);
    assert.equal(warning.mock.callCount(), recovered ? 0 : 1);
    assert.ok(!(await readdir(dir)).some(name => name.endsWith('.tmp')));
   } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    if (child) {
     const finalized = new Promise(resolve => { core.onSessionChanged = resolve; });
     child.ref();
     child.kill();
     await Promise.all([closed, finalized]);
    }
   }
  });
 }
});
