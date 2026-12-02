import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {getLinkInstaller} from '../desktop/link-installer180.mjs';

const origin='https://amber.ayuki-ayr1k.com',indexPath='/mirror/v1/index.json';
const releasePath='/mirror/v1/amberlink/1.8.0/',name='AmberLink-1.8.0-Setup-x64.exe';
const manifestPath=releasePath+'compatibility.json',installerPath=releasePath+name;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const exe=Buffer.from('MZ acceptance fixture');
const source=await readFile(new URL('../desktop/link-installer180.mjs',import.meta.url),'utf8');
const pin=/^const installerSha256='[a-f0-9]{64}';$/m;
assert.match(source,pin);
const fixtureSource=source.replace(pin,"const installerSha256='"+hash(exe)+"';");
const {getLinkInstaller:getFixtureInstaller}=await import(
 'data:text/javascript;base64,'+Buffer.from(fixtureSource).toString('base64')
);
function fixture({editIndex=()=>{},editManifest=()=>{},compatibilityBytes,releasedBytes=exe,installerBytes=releasedBytes,redirectAt}={}){
 const record=(path,bytes)=>({path,size:bytes.length,sha256:hash(bytes)});
 const winRecord=record(installerPath,releasedBytes);
 const compat={schema:1,protocol:1,launcherMajor:1,launcherMinMinor:8,version:'1.8.0',channel:'stable',
  files:{windows:{name,size:winRecord.size,sha256:winRecord.sha256}}};
 editManifest(compat);
 const bytes=Buffer.from(JSON.stringify(compat));
 const row={compatibility:record(manifestPath,bytes),files:{[name]:winRecord}};
 const index={schema:1,products:{AmberLink:{repo:'ayr1k/amberLink',versions:{'1.8.0':row}}}};
 editIndex(index,row);
 const seen=[];
 async function fetcher(url,options){
  assert.equal(url.origin,origin);
  assert.equal(options.redirect,'error');
  assert.equal(options.credentials,'omit');
  assert.equal(options.cache,'no-store');
  assert.equal(new Headers(options.headers).has('authorization'),false);
  seen.push(url.pathname);
  if(url.pathname===redirectAt)return Response.redirect('https://github.com/ayr1k/amberLink/releases/',302);
  if(url.pathname===indexPath)return Response.json(index);
  if(url.pathname===manifestPath)return new Response(compatibilityBytes??bytes);
  if(url.pathname===installerPath)return new Response(installerBytes);
  assert.fail('Unexpected request');
 }
 return {fetcher,seen};
}
async function directory(t){
 const dir=await mkdtemp(join(tmpdir(),'amberlink-test-'));
 t.after(()=>rm(dir,{force:true,recursive:true}));
 return dir;
}

test('downloads the exact stable Windows installer through the anonymous official mirror',async t=>{
 const dir=await directory(t),progress=[],{fetcher,seen}=fixture();
 assert.deepEqual(await readFile(await getFixtureInstaller(dir,n=>progress.push(n),fetcher)),exe);
 assert.deepEqual(seen,[indexPath,manifestPath,installerPath]);
 assert.equal(progress.at(-1),100);
});

test('fails closed on missing stable mirror, foreign paths, corrupt metadata and redirects',async t=>{
 const dir=await directory(t);
 const scenarios=[
  [{editIndex:i=>{delete i.products.AmberLink;}},/mirror unavailable/,1],
  [{editIndex:i=>{const v=i.products.AmberLink.versions;v['1.8.0-rc.1']=v['1.8.0'];delete v['1.8.0'];}},/mirror unavailable/,1],
  [{editIndex:i=>{i.products.AmberLink.repo='another/repo';}},/mirror metadata/,1],
  [{editIndex:(_i,row)=>{row.compatibility.path='//example.invalid/compatibility.json';}},/mirror metadata/,1],
  [{editIndex:(_i,row)=>{row.files[name].path='https://github.com/ayr1k/amberLink/releases/';}},/mirror metadata/,1],
  [{editIndex:(_i,row)=>{row.files[name].size=512*1024*1024+1;}},/mirror metadata/,1],
  [{editIndex:(_i,row)=>{row.files[name].sha256='bad';}},/mirror metadata/,1],
  [{compatibilityBytes:'{}'},/Compatibility checksum mismatch/,2],
  [{editManifest:c=>{c.channel='preview';}},/Incompatible/,2],
  [{editManifest:c=>{c.protocol=2;}},/Incompatible/,2],
  [{editManifest:c=>{c.launcherMinMinor=9;}},/Incompatible/,2],
  [{editManifest:c=>{c.files.windows.sha256='0'.repeat(64);}},/Incompatible/,2],
  [{redirectAt:indexPath},/mirror unavailable/,1],
  [{redirectAt:manifestPath},/mirror unavailable/,2],
  [{redirectAt:installerPath},/mirror unavailable/,3],
  [{installerBytes:Buffer.alloc(exe.length,1)},/Installer checksum mismatch/,3],
  [{installerBytes:exe.subarray(0,-1)},/Installer checksum mismatch/,3],
  [{installerBytes:Buffer.concat([exe,Buffer.from('!')])},/Download exceeds limit/,3],
 ];
 for(const [scenario,expected,requests] of scenarios){
  const {fetcher,seen}=fixture(scenario);
  await assert.rejects(getFixtureInstaller(dir,()=>{},fetcher),expected);
  assert.equal(seen.length,requests);
  assert.deepEqual(await readdir(dir),[]);
 }
});

test('refuses a self-consistent mirror replacement before fetching the manifest or EXE',async t=>{
 const dir=await directory(t);
 const replacement=Buffer.from('MZ replacement controlled by the mirror');
 const {fetcher,seen}=fixture({releasedBytes:replacement});
 await assert.rejects(getLinkInstaller(dir,()=>{},fetcher),/Installer checksum differs from the reviewed release/);
 assert.deepEqual(seen,[indexPath]);
 assert.deepEqual(await readdir(dir),[]);
});
